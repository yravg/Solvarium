//! Pure Rust port of `app/src/agent/keyOutputs.ts` (AST-010 / CODE-17).
//! Extracts structured key outputs (edits CSV, screen views, sources, documents)
//! from a stored agent reply message, using RFC 4180 + formula-injection-safe CSV.

use serde_json::{Value, json};

fn is_plain_number_str(s: &str) -> bool {
    let b = s.as_bytes();
    if b.is_empty() {
        return false;
    }
    let mut i = 0;
    if b[0] == b'+' || b[0] == b'-' {
        i = 1;
    }
    let start = i;
    while i < b.len() && b[i].is_ascii_digit() {
        i += 1;
    }
    if i == start {
        return false;
    }
    if i < b.len() && b[i] == b'.' {
        i += 1;
        let fstart = i;
        while i < b.len() && b[i].is_ascii_digit() {
            i += 1;
        }
        if i == fstart {
            return false;
        }
    }
    i == b.len()
}

/// RFC 4180 + CSV-injection-safe cell formatter matching `app/src/util/csv.ts::csvCell`.
#[must_use]
pub fn csv_cell(v: Option<&Value>) -> String {
    let is_str = matches!(v, Some(Value::String(_)));
    let s = match v {
        None | Some(Value::Null) => String::new(),
        Some(Value::String(st)) => st.clone(),
        Some(Value::Number(n)) => n.to_string(),
        Some(Value::Bool(b)) => b.to_string(),
        Some(other) => serde_json::to_string(other).unwrap_or_default(),
    };
    let risky = is_str
        && s.bytes()
            .next()
            .is_some_and(|b| matches!(b, b'=' | b'+' | b'-' | b'@' | b'\t' | b'\r'))
        && !is_plain_number_str(&s);
    let t = if risky { format!("'{s}") } else { s };
    if t.bytes().any(|b| matches!(b, b'"' | b',' | b'\r' | b'\n')) {
        format!("\"{}\"", t.replace('"', "\"\""))
    } else {
        t
    }
}

/// Extract key outputs from a stored agent message (`keyOutputs`).
#[must_use]
pub fn key_outputs(m: &Value) -> Vec<Value> {
    if m.get("role").and_then(Value::as_str) != Some("agent") {
        return Vec::new();
    }
    let mut out = Vec::new();
    if let Some(p) = m.get("proposal").filter(|v| v.is_object())
        && let Some(raw_rows) = p.get("rows").and_then(Value::as_array)
        && !raw_rows.is_empty()
    {
        let rows: Vec<&Value> = raw_rows
            .iter()
            .filter(|r| r.get("field").and_then(Value::as_str) != Some("warning"))
            .collect();
        let status = p
            .get("status")
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty())
            .unwrap_or("pending");
        let ids: Vec<Value> = p
            .get("matches")
            .or_else(|| m.get("matches"))
            .and_then(Value::as_array)
            .map(|arr| arr.iter().take(1).cloned().collect())
            .unwrap_or_default();
        let mut csv_lines = vec!["activity,field,before,after".to_string()];
        for r in &rows {
            let act = r
                .get("name")
                .filter(|v| !v.is_null() && v.as_str() != Some(""))
                .or_else(|| {
                    r.get("id")
                        .filter(|v| !v.is_null() && v.as_str() != Some(""))
                });
            let line = [
                csv_cell(act),
                csv_cell(r.get("field")),
                csv_cell(r.get("before")),
                csv_cell(r.get("after")),
            ]
            .join(",");
            csv_lines.push(line);
        }
        let plural = if rows.len() == 1 { "" } else { "s" };
        out.push(json!({
            "kind": "edits",
            "label": format!("{} edit{plural} ({status})", rows.len()),
            "open": { "tab": "gantt", "ids": ids },
            "download": {
                "name": "agent-edits.csv",
                "mime": "text/csv",
                "text": csv_lines.join("\n"),
            }
        }));
    }

    if let Some(refs) = m.get("refs").and_then(Value::as_array) {
        for r in refs {
            if r.get("kind").and_then(Value::as_str) == Some("screen")
                && let Some(to) = r.get("to").and_then(Value::as_array)
            {
                out.push(json!({
                    "kind": "views",
                    "label": r.get("label").cloned().unwrap_or(Value::Null),
                    "open": {
                        "tab": to.first().cloned().unwrap_or(Value::Null),
                        "sub": to.get(1).cloned().filter(|v| !v.is_null()).unwrap_or(Value::Null),
                    },
                    "download": Value::Null,
                }));
            }
        }
    }

    if let Some(sources) = m.get("sources").and_then(Value::as_array) {
        for s in sources {
            let n = match s.get("n") {
                Some(Value::Number(num)) => num.to_string(),
                Some(Value::String(st)) => st.clone(),
                _ => "undefined".to_string(),
            };
            let cite = s.get("cite").cloned().unwrap_or(Value::Null);
            out.push(json!({
                "kind": "sources",
                "label": cite,
                "open": { "feature": "F87", "props": { "factId": s.get("factId").cloned().unwrap_or(Value::Null) } },
                "download": { "name": format!("source-{n}.txt"), "mime": "text/plain", "text": cite },
            }));
        }
    }

    if let Some(sr) = m.get("skillRun").filter(|v| v.is_object()) {
        let title = sr
            .get("title")
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty())
            .unwrap_or("Skill run report");
        let open = sr
            .get("open")
            .filter(|v| !v.is_null())
            .cloned()
            .unwrap_or_else(|| json!({ "feature": "F86", "props": { "tab": "run" } }));
        let file = sr
            .get("file")
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty())
            .unwrap_or("skill-run.md");
        let md = sr.get("markdown").and_then(Value::as_str).unwrap_or("");
        out.push(json!({
            "kind": "documents",
            "label": title,
            "open": open,
            "download": { "name": file, "mime": "text/markdown", "text": md },
        }));
    }

    if let Some(text) = m.get("text").and_then(Value::as_str)
        && text.chars().count() > 400
    {
        out.push(json!({
            "kind": "documents",
            "label": "Answer as a document",
            "open": Value::Null,
            "download": { "name": "agent-answer.md", "mime": "text/markdown", "text": text },
        }));
    }

    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extracts_edits_views_sources_and_docs() {
        assert_eq!(csv_cell(Some(&json!("=SUM(A1)"))), "'=SUM(A1)");
        assert_eq!(csv_cell(Some(&json!("-2"))), "-2");
        let msg = json!({
            "role": "agent",
            "proposal": {
                "status": "accepted",
                "matches": ["A1"],
                "rows": [
                    {"id": "A1", "name": "Excavate", "field": "dur", "before": 5, "after": 8},
                    {"field": "warning", "before": "", "after": "ignore"}
                ]
            },
            "refs": [{"kind": "screen", "label": "Health", "to": ["assurance", "dcma"]}],
            "sources": [{"n": 1, "cite": "Clause 8.4", "factId": "f1"}],
            "text": "a".repeat(401)
        });
        let outs = key_outputs(&msg);
        assert_eq!(outs.len(), 4);
        assert_eq!(outs[0]["label"], json!("1 edit (accepted)"));
    }
}
