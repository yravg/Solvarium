//! Declarative SolvaMod view tree validator, cap enforcer, and plain-text renderer
//! (port of `app/src/plugins/viewTree.ts`).

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

pub const VIEW_TYPES: &[&str] = &["text", "list", "table", "badge", "button"];
pub const TEXT_TONES: &[&str] = &["muted", "strong"];
pub const BADGE_TONES: &[&str] = &["info", "ok", "warn", "bad"];

pub const CAP_NODES: usize = 400;
pub const CAP_TOP: usize = 50;
pub const CAP_TEXT: usize = 2000;
pub const CAP_LABEL: usize = 80;
pub const CAP_ITEMS: usize = 100;
pub const CAP_COLUMNS: usize = 12;
pub const CAP_ROWS: usize = 200;

/// Result of [`normalize_view`].
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct NormalizeViewResult {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub view: Option<Vec<Value>>,
    pub errors: Vec<String>,
}

/// Result of [`normalize_result`].
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct NormalizedModResult {
    pub kind: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub view: Option<Vec<Value>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub proposal: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

fn slice_chars(s: &str, max: usize) -> String {
    s.chars().take(max).collect()
}

fn cell_text(v: &Value, max: usize) -> Option<String> {
    match v {
        Value::Number(n) => {
            let f = n.as_f64()?;
            if !f.is_finite() {
                return None;
            }
            if f.fract() == 0.0 && f.abs() < 1e15 {
                Some(format!("{}", f as i64))
            } else {
                Some(format!("{f}"))
            }
        }
        Value::String(s) => Some(slice_chars(s, max)),
        _ => None,
    }
}

fn normalize_node(
    n: &Value,
    at: &str,
    allow: &[&str],
    count: &mut usize,
    errors: &mut Vec<String>,
) -> Option<Value> {
    *count += 1;
    if *count > CAP_NODES {
        if *count == CAP_NODES + 1 {
            errors.push(format!("the view has more than {CAP_NODES} parts"));
        }
        return None;
    }
    if let Some(s) = n.as_str()
        && allow.contains(&"text")
    {
        return Some(json!({ "type": "text", "text": slice_chars(s, CAP_TEXT) }));
    }
    let Some(obj) = n.as_object() else {
        errors.push(format!("{at} must be an object with a type"));
        return None;
    };
    let typ = obj
        .get("type")
        .and_then(Value::as_str)
        .unwrap_or("undefined");
    if !allow.contains(&typ) {
        errors.push(format!(
            "{at}: unknown view type \"{typ}\" (one of {})",
            allow.join(", ")
        ));
        return None;
    }

    match typ {
        "text" | "badge" => {
            let cap = if typ == "text" { CAP_TEXT } else { CAP_LABEL };
            let Some(text) = obj.get("text").and_then(|v| cell_text(v, cap)) else {
                errors.push(format!("{at}.text must be text"));
                return None;
            };
            let tones = if typ == "text" {
                TEXT_TONES
            } else {
                BADGE_TONES
            };
            let tone = obj
                .get("tone")
                .and_then(Value::as_str)
                .filter(|t| tones.contains(t));
            let mut m = serde_json::Map::new();
            m.insert("type".into(), Value::String(typ.into()));
            m.insert("text".into(), Value::String(text));
            if let Some(t) = tone {
                m.insert("tone".into(), Value::String(t.into()));
            }
            Some(Value::Object(m))
        }
        "list" => {
            let Some(items_arr) = obj.get("items").and_then(Value::as_array) else {
                errors.push(format!("{at}.items must be a list"));
                return None;
            };
            if items_arr.len() > CAP_ITEMS {
                errors.push(format!("{at}.items: at most {CAP_ITEMS}"));
            }
            let ordered = obj.get("ordered").and_then(Value::as_bool) == Some(true);
            let mut items = Vec::new();
            for (i, x) in items_arr.iter().take(CAP_ITEMS).enumerate() {
                if let Some(item) = normalize_node(
                    x,
                    &format!("{at}.items[{i}]"),
                    &["text", "badge"],
                    count,
                    errors,
                ) {
                    items.push(item);
                }
            }
            Some(json!({ "type": "list", "ordered": ordered, "items": items }))
        }
        "table" => {
            let cols_arr = obj.get("columns").and_then(Value::as_array);
            let cols_ok =
                cols_arr.is_some_and(|arr| arr.iter().all(|c| cell_text(c, CAP_LABEL).is_some()));
            if !cols_ok {
                errors.push(format!("{at}.columns must be a list of texts"));
                return None;
            }
            let rows_arr = obj.get("rows").and_then(Value::as_array);
            let rows_ok = rows_arr.is_some_and(|arr| arr.iter().all(Value::is_array));
            if !rows_ok {
                errors.push(format!("{at}.rows must be a list of rows (lists)"));
                return None;
            }
            let cols_raw = cols_arr.map_or(&[][..], Vec::as_slice);
            let rows_raw = rows_arr.map_or(&[][..], Vec::as_slice);
            if cols_raw.len() > CAP_COLUMNS {
                errors.push(format!("{at}.columns: at most {CAP_COLUMNS}"));
            }
            if rows_raw.len() > CAP_ROWS {
                errors.push(format!("{at}.rows: at most {CAP_ROWS}"));
            }
            let cols: Vec<String> = cols_raw
                .iter()
                .take(CAP_COLUMNS)
                .filter_map(|c| cell_text(c, CAP_LABEL))
                .collect();
            let mut rows = Vec::new();
            for (ri, r) in rows_raw.iter().take(CAP_ROWS).enumerate() {
                let r_slice = r.as_array().map_or(&[][..], Vec::as_slice);
                let mut row_out = Vec::with_capacity(cols.len());
                for ci in 0..cols.len() {
                    let v = r_slice.get(ci);
                    let cell_node = match v {
                        None | Some(Value::Null) => json!({ "type": "text", "text": "" }),
                        Some(val) => {
                            if let Some(t) = cell_text(val, CAP_LABEL * 4) {
                                json!({ "type": "text", "text": t })
                            } else {
                                normalize_node(
                                    val,
                                    &format!("{at}.rows[{ri}][{ci}]"),
                                    &["badge"],
                                    count,
                                    errors,
                                )
                                .unwrap_or_else(|| json!({ "type": "text", "text": "" }))
                            }
                        }
                    };
                    row_out.push(cell_node);
                }
                rows.push(Value::Array(row_out));
            }
            Some(json!({ "type": "table", "columns": cols, "rows": rows }))
        }
        "button" => {
            let label = obj
                .get("label")
                .and_then(|v| cell_text(v, CAP_LABEL))
                .filter(|s| !s.is_empty());
            let Some(label) = label else {
                errors.push(format!("{at}.label must be text"));
                return None;
            };
            let p = obj.get("propose").and_then(Value::as_object);
            let p_label = p
                .and_then(|po| po.get("label"))
                .and_then(Value::as_str)
                .filter(|s| !s.trim().is_empty());
            let p_edits = p
                .and_then(|po| po.get("edits"))
                .and_then(Value::as_array)
                .filter(|a| !a.is_empty());
            let (Some(pl), Some(pe)) = (p_label, p_edits) else {
                errors.push(format!(
                    "{at}.propose must be a change set {{ label, edits }} (a button can only ask for a proposal)"
                ));
                return None;
            };
            for k in obj.keys() {
                if !matches!(k.as_str(), "type" | "label" | "propose") {
                    errors.push(format!(
                        "{at}: a button takes only label and propose, not \"{k}\""
                    ));
                }
            }
            Some(json!({
                "type": "button",
                "label": label,
                "propose": {
                    "label": slice_chars(pl, CAP_LABEL * 2),
                    "edits": pe
                }
            }))
        }
        _ => None,
    }
}

/// Normalize and validate a SolvaMod view tree (`normalizeView` in `viewTree.ts`).
#[must_use]
pub fn normalize_view(input: &Value) -> NormalizeViewResult {
    if input.is_null() {
        return NormalizeViewResult {
            ok: false,
            view: None,
            errors: vec!["the view is empty".to_string()],
        };
    }
    let list: Vec<&Value> = match input.as_array() {
        Some(arr) => arr.iter().collect(),
        None => vec![input],
    };
    if list.is_empty() {
        return NormalizeViewResult {
            ok: false,
            view: None,
            errors: vec!["the view is empty".to_string()],
        };
    }
    let mut errors = Vec::new();
    let mut count = 0usize;
    if list.len() > CAP_TOP {
        errors.push(format!("the view has more than {CAP_TOP} top-level parts"));
    }
    let mut view = Vec::new();
    for (i, n) in list.into_iter().take(CAP_TOP).enumerate() {
        if let Some(node) = normalize_node(
            n,
            &format!("view[{i}]"),
            VIEW_TYPES,
            &mut count,
            &mut errors,
        ) {
            view.push(node);
        }
    }
    if errors.is_empty() {
        NormalizeViewResult {
            ok: true,
            view: Some(view),
            errors,
        }
    } else {
        NormalizeViewResult {
            ok: false,
            view: None,
            errors,
        }
    }
}

/// Normalize a SolvaMod command return value (`normalizeResult` in `viewTree.ts`).
#[must_use]
pub fn normalize_result(r: &Value) -> NormalizedModResult {
    if r.is_null() || r.as_str() == Some("") {
        return NormalizedModResult {
            kind: "empty".into(),
            text: None,
            view: None,
            proposal: None,
            error: None,
        };
    }
    if let Some(s) = r.as_str() {
        return NormalizedModResult {
            kind: "text".into(),
            text: Some(slice_chars(s, CAP_TEXT)),
            view: None,
            proposal: None,
            error: None,
        };
    }
    if let Some(t) = cell_text(r, CAP_TEXT) {
        return NormalizedModResult {
            kind: "text".into(),
            text: Some(t),
            view: None,
            proposal: None,
            error: None,
        };
    }
    if let Some(obj) = r.as_object() {
        if let Some(p) = obj.get("proposal").filter(|v| !v.is_null()) {
            let valid = p.as_object().and_then(|po| {
                let lbl = po.get("label").and_then(Value::as_str)?;
                let edits = po.get("edits").and_then(Value::as_array)?;
                if edits.is_empty() {
                    return None;
                }
                Some(json!({ "label": lbl, "edits": edits }))
            });
            return match valid {
                Some(prop) => NormalizedModResult {
                    kind: "proposal".into(),
                    text: None,
                    view: None,
                    proposal: Some(prop),
                    error: None,
                },
                None => NormalizedModResult {
                    kind: "error".into(),
                    text: None,
                    view: None,
                    proposal: None,
                    error: Some("proposal must be a change set { label, edits }".into()),
                },
            };
        }
        if let Some(v) = obj.get("view").filter(|x| !x.is_null()) {
            let nv = normalize_view(v);
            return if nv.ok {
                NormalizedModResult {
                    kind: "view".into(),
                    text: None,
                    view: nv.view,
                    proposal: None,
                    error: None,
                }
            } else {
                NormalizedModResult {
                    kind: "error".into(),
                    text: None,
                    view: None,
                    proposal: None,
                    error: Some(nv.errors.join("; ")),
                }
            };
        }
        if obj.get("type").is_none()
            && let Some(tv) = obj.get("text").filter(|x| !x.is_null())
        {
            return match cell_text(tv, CAP_TEXT) {
                Some(t) => NormalizedModResult {
                    kind: "text".into(),
                    text: Some(t),
                    view: None,
                    proposal: None,
                    error: None,
                },
                None => NormalizedModResult {
                    kind: "error".into(),
                    text: None,
                    view: None,
                    proposal: None,
                    error: Some("text must be text".into()),
                },
            };
        }
    }
    let nv = normalize_view(r);
    if nv.ok {
        NormalizedModResult {
            kind: "view".into(),
            text: None,
            view: nv.view,
            proposal: None,
            error: None,
        }
    } else {
        NormalizedModResult {
            kind: "error".into(),
            text: None,
            view: None,
            proposal: None,
            error: Some(nv.errors.join("; ")),
        }
    }
}

/// Render a normalized view tree as plain lines (`viewText` in `viewTree.ts`).
#[must_use]
pub fn view_text(view: &[Value]) -> String {
    fn one(n: &Value) -> String {
        let t = n.get("type").and_then(Value::as_str).unwrap_or("");
        let txt = n.get("text").and_then(Value::as_str).unwrap_or("");
        match t {
            "badge" => format!("[{txt}]"),
            "text" => txt.to_string(),
            _ => String::new(),
        }
    }
    let mut out = Vec::new();
    for n in view {
        match n.get("type").and_then(Value::as_str).unwrap_or("") {
            "text" | "badge" => out.push(one(n)),
            "list" => {
                let ordered = n.get("ordered").and_then(Value::as_bool) == Some(true);
                if let Some(items) = n.get("items").and_then(Value::as_array) {
                    for (i, x) in items.iter().enumerate() {
                        let pfx = if ordered {
                            format!("{}. ", i + 1)
                        } else {
                            "- ".to_string()
                        };
                        out.push(format!("{pfx}{}", one(x)));
                    }
                }
            }
            "table" => {
                if let Some(cols) = n.get("columns").and_then(Value::as_array) {
                    let hdr: Vec<&str> = cols.iter().filter_map(Value::as_str).collect();
                    out.push(hdr.join(" | "));
                }
                if let Some(rows) = n.get("rows").and_then(Value::as_array) {
                    for r in rows {
                        if let Some(cells) = r.as_array() {
                            let line: Vec<String> = cells.iter().map(one).collect();
                            out.push(line.join(" | "));
                        }
                    }
                }
            }
            "button" => {
                let lbl = n.get("label").and_then(Value::as_str).unwrap_or("");
                out.push(format!("({lbl})"));
            }
            _ => {}
        }
    }
    out.join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_and_renders_view_tree() {
        let raw = json!([
            { "type": "badge", "text": "OK", "tone": "ok" },
            { "type": "list", "ordered": true, "items": ["First", { "type": "badge", "text": "Warn", "tone": "warn" }] },
            { "type": "table", "columns": ["ID", "Dur"], "rows": [["A1", 5]] }
        ]);
        let r = normalize_view(&raw);
        assert!(r.ok);
        let txt = view_text(r.view.as_deref().unwrap_or(&[]));
        assert_eq!(txt, "[OK]\n1. First\n2. [Warn]\nID | Dur\nA1 | 5");
    }
}
