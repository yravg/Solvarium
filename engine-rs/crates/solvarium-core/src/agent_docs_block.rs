//! Pure Rust port of `app/src/agent/docsBlock.ts` (WF-T02).
//! Formats attached document references into concise context notes (`refs_note`)
//! and bounded prompt blocks (`docs_block`).

use serde_json::Value;

pub const DOCS_MAX_CHARS: usize = 20_000;

fn ocr_said_check(r: &Value) -> String {
    let Some(ocr) = r.get("ocr").filter(|v| v.is_object()) else {
        return String::new();
    };
    let conf = ocr
        .get("confidence")
        .and_then(Value::as_f64)
        .map(|v| {
            if v.fract() == 0.0 {
                format!("{}", v as i64)
            } else {
                format!("{v}")
            }
        })
        .unwrap_or_default();
    format!("a scan read by OCR at about {conf}% confidence; check figures against the page")
}

fn ocr_said_block(r: &Value) -> String {
    let Some(ocr) = r.get("ocr").filter(|v| v.is_object()) else {
        return String::new();
    };
    let conf = ocr
        .get("confidence")
        .and_then(Value::as_f64)
        .map(|v| {
            if v.fract() == 0.0 {
                format!("{}", v as i64)
            } else {
                format!("{v}")
            }
        })
        .unwrap_or_default();
    let low_pages: Vec<String> = ocr
        .get("lowPages")
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .filter_map(|p| p.as_i64().map(|n| n.to_string()))
                .collect()
        })
        .unwrap_or_default();
    let tail = if low_pages.is_empty() {
        "no weak page; do not state a figure from it as certain; ".to_string()
    } else {
        format!(
            "low on page {}; do not state a figure from it as certain; ",
            low_pages.join(", ")
        )
    };
    format!("a scan read by OCR at about {conf}% confidence; {tail}")
}

/// Format a one-line reference note for attached files.
#[must_use]
pub fn refs_note(refs: &[Value]) -> String {
    let list: Vec<&Value> = refs
        .iter()
        .filter(|r| {
            r.get("name")
                .and_then(Value::as_str)
                .is_some_and(|s| !s.is_empty())
        })
        .collect();
    if list.is_empty() {
        return String::new();
    }
    let items: Vec<String> = list
        .iter()
        .map(|r| {
            let name = r.get("name").and_then(Value::as_str).unwrap_or("");
            let what = if r.get("kind").and_then(Value::as_str) == Some("document") {
                let ocr = ocr_said_check(r);
                if ocr.is_empty() {
                    "document".to_string()
                } else {
                    format!("document, {ocr}")
                }
            } else {
                let n = r
                    .get("sheets")
                    .and_then(Value::as_array)
                    .map_or(0, Vec::len);
                if n == 1 {
                    "1 sheet".to_string()
                } else {
                    format!("{n} sheets")
                }
            };
            format!("**{name}** ({what})")
        })
        .collect();
    format!(
        "Read as context with this question, not the open schedule: {}. Ask about them by name.",
        items.join(", ")
    )
}

/// Format attached documents as bounded prompt text (capped at `max_chars` UTF-16 code units / chars).
#[must_use]
pub fn docs_block(refs: &[Value], max_chars: usize) -> String {
    let mut out = String::new();
    let mut out_chars = 0usize;
    for r in refs {
        if r.get("kind").and_then(Value::as_str) != Some("document") {
            continue;
        }
        let Some(text) = r
            .get("text")
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty())
        else {
            continue;
        };
        let name = r.get("name").and_then(Value::as_str).unwrap_or("");
        let pages_str = r
            .get("pages")
            .and_then(Value::as_u64)
            .filter(|&p| p > 0)
            .map(|p| format!(", {p} pages"))
            .unwrap_or_default();
        let f = r.get("facts");
        let mut fact_parts = Vec::new();
        if let Some(iso) = f
            .and_then(|fo| fo.get("dated"))
            .and_then(|d| d.get("iso"))
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty())
        {
            fact_parts.push(format!("letter date {iso}"));
        } else {
            fact_parts.push("no letter date found".to_string());
        }
        if let Some(periods) = f.and_then(|fo| fo.get("periods")).and_then(Value::as_array) {
            for p in periods {
                let ptxt = p.get("text").and_then(Value::as_str).unwrap_or("");
                let due_str = match p.get("due").filter(|v| v.is_object()) {
                    Some(d) => {
                        let iso = d.get("iso").and_then(Value::as_str).unwrap_or("");
                        let rule = d.get("rule").and_then(Value::as_str).unwrap_or("");
                        format!(" -> due {iso} ({rule})")
                    }
                    None => String::new(),
                };
                fact_parts.push(format!("\"{ptxt}\"{due_str}"));
            }
        }
        if let Some(clauses) = f
            .and_then(|fo| fo.get("clauses"))
            .and_then(Value::as_array)
            .filter(|arr| !arr.is_empty())
        {
            let cl: Vec<&str> = clauses.iter().filter_map(Value::as_str).collect();
            if !cl.is_empty() {
                fact_parts.push(format!("clauses {}", cl.join(", ")));
            }
        }
        let facts = fact_parts.join("; ");
        let ocr = ocr_said_block(r);
        let block = format!(
            "\n### {name} (document{pages_str}; {ocr}read-only, not the open schedule)\nRead by the rules: {facts}\n{text}\n"
        );
        let block_chars = block.chars().count();
        if out_chars + block_chars > max_chars {
            let take = max_chars.saturating_sub(out_chars);
            let cut: String = block.chars().take(take).collect();
            out.push_str(&cut);
            out.push_str("\n[the document text is cut here]\n");
            break;
        }
        out.push_str(&block);
        out_chars += block_chars;
    }
    if out.is_empty() {
        String::new()
    } else {
        format!(
            "The planner attached these documents as context. Quote them with their page when you use them.\n{out}"
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn formats_refs_note_and_docs_block() {
        let refs = vec![
            json!({"name": "Notice.pdf", "kind": "document", "pages": 3, "text": "Clause 20.1 notice.", "facts": {"dated": {"iso": "2026-05-01"}, "clauses": ["20.1"]}}),
            json!({"name": "Rates.xlsx", "kind": "sheet", "sheets": ["S1"]}),
        ];
        assert!(refs_note(&refs).contains("**Notice.pdf** (document)"));
        assert!(refs_note(&refs).contains("**Rates.xlsx** (1 sheet)"));
        let blk = docs_block(&refs, DOCS_MAX_CHARS);
        assert!(blk.contains("letter date 2026-05-01; clauses 20.1"));
        let cut = docs_block(&refs, 40);
        assert!(cut.contains("[the document text is cut here]"));
    }
}
