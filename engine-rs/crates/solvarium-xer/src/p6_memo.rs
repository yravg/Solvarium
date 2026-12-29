//! `TASKMEMO` notebook topics and `TASKPROC` step descriptions (port of `app/src/io/p6Memo.ts`).

use std::collections::{BTreeMap, HashMap};

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::{XerDocument, parse_xer};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct P6MemoItem {
    pub id: String,
    pub topic: String,
    pub text: String,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct P6BpExt {
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub memos: BTreeMap<String, Vec<P6MemoItem>>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub topics: Vec<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct W4ApplyOutput {
    pub stepped: bool,
    pub memo_count: usize,
    pub step_descs: BTreeMap<String, Vec<Option<String>>>,
    pub memos: BTreeMap<String, Vec<P6MemoItem>>,
    pub topics: Vec<String>,
}

fn strip_tag_block(input: &str, tag: &str) -> String {
    let lower = input.to_ascii_lowercase();
    let open_pat = format!("<{tag}");
    let close_pat = format!("</{tag}>");
    let mut out = String::with_capacity(input.len());
    let mut pos = 0usize;
    while let Some(rel) = lower[pos..].find(&open_pat) {
        let start = pos + rel;
        let after = start + open_pat.len();
        let next_ch = lower.as_bytes().get(after).copied();
        let boundary = next_ch.is_none_or(|b| !b.is_ascii_alphanumeric() && b != b'_');
        if !boundary {
            out.push_str(&input[pos..after]);
            pos = after;
            continue;
        }
        out.push_str(&input[pos..start]);
        if let Some(gt) = lower[after..].find('>') {
            let body_start = after + gt + 1;
            if let Some(close_rel) = lower[body_start..].find(&close_pat) {
                pos = body_start + close_rel + close_pat.len();
            } else {
                pos = input.len();
            }
        } else {
            pos = input.len();
        }
    }
    if pos < input.len() {
        out.push_str(&input[pos..]);
    }
    out
}

fn decode_entities(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let bytes = s.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'&'
            && let Some(semi_rel) = s[i + 1..].find(';')
        {
            let ent = &s[i + 1..i + 1 + semi_rel];
            let decoded = if let Some(rest) = ent.strip_prefix('#') {
                let code =
                    if let Some(hex) = rest.strip_prefix('x').or_else(|| rest.strip_prefix('X')) {
                        u32::from_str_radix(hex, 16).ok()
                    } else {
                        rest.parse::<u32>().ok()
                    };
                code.and_then(char::from_u32).map(|c| c.to_string())
            } else {
                match ent.to_ascii_lowercase().as_str() {
                    "amp" => Some("&".to_owned()),
                    "lt" => Some("<".to_owned()),
                    "gt" => Some(">".to_owned()),
                    "quot" => Some("\"".to_owned()),
                    "apos" => Some("'".to_owned()),
                    "nbsp" => Some(" ".to_owned()),
                    _ => None,
                }
            };
            if let Some(rep) = decoded {
                out.push_str(&rep);
                i += semi_rel + 2;
                continue;
            }
        }
        if let Some(ch) = s[i..].chars().next() {
            out.push(ch);
            i += ch.len_utf8();
        } else {
            break;
        }
    }
    out
}

/// Port of `memoText` in `xer.js`: converts P6 HTML notebook text to clean plain text.
pub fn memo_text(html: &str) -> String {
    let mut out = String::with_capacity(html.len());
    let mut i = 0;
    let bytes = html.as_bytes();
    while i < bytes.len() {
        if bytes[i] == b'<'
            && let Some(gt_rel) = html[i + 1..].find('>')
        {
            let tag_inner = html[i + 1..i + 1 + gt_rel].trim().to_ascii_lowercase();
            if tag_inner == "br" || tag_inner == "br/" || tag_inner == "br /" {
                out.push('\n');
            } else if let Some(closing) = tag_inner.strip_prefix('/') {
                let name = closing.trim();
                if matches!(
                    name,
                    "p" | "div" | "li" | "tr" | "h1" | "h2" | "h3" | "h4" | "h5" | "h6"
                ) {
                    out.push('\n');
                }
            }
            i += gt_rel + 2;
            continue;
        }
        if let Some(ch) = html[i..].chars().next() {
            out.push(ch);
            i += ch.len_utf8();
        } else {
            break;
        }
    }
    let decoded = decode_entities(&out);
    decoded
        .split('\n')
        .map(|line| {
            let trimmed = line.trim_end_matches('\r');
            trimmed.split_whitespace().collect::<Vec<_>>().join(" ")
        })
        .filter(|line| !line.is_empty())
        .collect::<Vec<_>>()
        .join("\n")
}

/// Strip `<script>` and `<style>` blocks, then convert HTML to plain text (`safeMemo`).
pub fn safe_memo(html: &str) -> String {
    let no_script = strip_tag_block(html, "script");
    let no_style = strip_tag_block(&no_script, "style");
    memo_text(&no_style)
}

/// Extract `P6BP` extension bag from a project JSON object (`p6bpExt`).
pub fn p6bp_ext(project: &Value) -> P6BpExt {
    project
        .get("ext")
        .and_then(|e| e.get("P6BP"))
        .and_then(|v| serde_json::from_value::<P6BpExt>(v.clone()).ok())
        .unwrap_or_default()
}

/// Apply `TASKPROC` step descriptions and `TASKMEMO`/`MEMOTYPE` notebooks from an XER document.
pub fn apply_w4_import(
    doc: &XerDocument,
    task_id_map: &HashMap<String, String>,
    activity_step_counts: &HashMap<String, usize>,
) -> W4ApplyOutput {
    let mut out = W4ApplyOutput::default();

    if let Some(tp) = doc.table("TASKPROC") {
        let mut proc_by: BTreeMap<String, Vec<(f64, f64, String)>> = BTreeMap::new();
        for ri in 0..tp.rows.len() {
            let tid = tp.get(ri, "task_id").unwrap_or("");
            let Some(act_id) = task_id_map.get(tid) else {
                continue;
            };
            if !activity_step_counts.contains_key(act_id) {
                continue;
            }
            let seq = tp
                .get(ri, "seq_num")
                .and_then(|s| s.parse::<f64>().ok())
                .unwrap_or(0.0);
            let pid = tp
                .get(ri, "proc_id")
                .and_then(|s| s.parse::<f64>().ok())
                .unwrap_or(0.0);
            let descr = tp.get(ri, "proc_descr").unwrap_or("").to_owned();
            proc_by
                .entry(act_id.clone())
                .or_default()
                .push((seq, pid, descr));
        }
        for (act_id, mut rows) in proc_by {
            rows.sort_by(|a, b| a.0.total_cmp(&b.0).then_with(|| a.1.total_cmp(&b.1)));
            let step_count = *activity_step_counts.get(&act_id).unwrap_or(&0);
            let mut descs = Vec::with_capacity(step_count);
            let mut any_changed = false;
            for i in 0..step_count {
                let d = rows.get(i).map(|r| safe_memo(&r.2)).unwrap_or_default();
                if !d.is_empty() {
                    any_changed = true;
                    descs.push(Some(d));
                } else {
                    descs.push(None);
                }
            }
            if any_changed {
                out.stepped = true;
                out.step_descs.insert(act_id, descs);
            }
        }
    }

    let mut topic_map: HashMap<String, String> = HashMap::new();
    let mut topic_order: Vec<String> = Vec::new();
    if let Some(mt) = doc.table("MEMOTYPE") {
        for ri in 0..mt.rows.len() {
            let id = mt.get(ri, "memo_type_id").unwrap_or("").to_owned();
            let name = mt.get(ri, "memo_type").unwrap_or("").to_owned();
            if !name.is_empty() && !topic_order.contains(&name) {
                topic_order.push(name.clone());
            }
            topic_map.insert(id, name);
        }
    }
    out.topics = topic_order;

    if let Some(tm) = doc.table("TASKMEMO") {
        let mut n = 0usize;
        for ri in 0..tm.rows.len() {
            let tid = tm.get(ri, "task_id").unwrap_or("");
            let Some(act_id) = task_id_map.get(tid) else {
                continue;
            };
            if !activity_step_counts.contains_key(act_id) {
                continue;
            }
            let text = safe_memo(tm.get(ri, "task_memo").unwrap_or(""));
            let mt_id = tm.get(ri, "memo_type_id").unwrap_or("");
            let head = topic_map
                .get(mt_id)
                .map(|s| s.trim().to_owned())
                .unwrap_or_default();
            if head.is_empty() && text.is_empty() {
                continue;
            }
            let mid = tm.get(ri, "memo_id").filter(|s| !s.is_empty());
            let item_id = match mid {
                Some(m) => format!("p6{m}"),
                None => format!("p6{n}"),
            };
            out.memos
                .entry(act_id.clone())
                .or_default()
                .push(P6MemoItem {
                    id: item_id,
                    topic: head,
                    text,
                });
            n += 1;
        }
        out.memo_count = n;
    }

    out
}

/// Convenience wrapper parsing raw XER text directly.
pub fn apply_w4_import_text(
    xer_text: &str,
    task_id_map: &HashMap<String, String>,
    activity_step_counts: &HashMap<String, usize>,
) -> Option<W4ApplyOutput> {
    let doc = parse_xer(xer_text).ok()?;
    Some(apply_w4_import(&doc, task_id_map, activity_step_counts))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn strips_scripts_styles_and_decodes_entities() {
        let html = "<style>body{color:red}</style><p>Hello &amp; <b>world</b><script>alert(1)</script></p><br/>Line&#32;2";
        assert_eq!(safe_memo(html), "Hello & world\nLine 2");
    }

    #[test]
    fn extracts_memos_and_steps_from_xer() {
        let xer = "ERMHDR\t20.12\r\n\
%T\tMEMOTYPE\r\n%F\tmemo_type_id\tmemo_type\r\n%R\t1\tScope\r\n\
%T\tTASKMEMO\r\n%F\tmemo_id\ttask_id\tmemo_type_id\ttask_memo\r\n%R\t55\t1001\t1\t<p>Install&nbsp;deck</p>\r\n\
%T\tTASKPROC\r\n%F\tproc_id\ttask_id\tseq_num\tproc_descr\r\n%R\t9\t1001\t2\t<div>Weld</div>\r\n%R\t8\t1001\t1\t<div>Fit</div>\r\n%E\r\n";
        let map = [("1001".into(), "A10".into())].into_iter().collect();
        let steps = [("A10".into(), 2usize)].into_iter().collect();
        let res = apply_w4_import_text(xer, &map, &steps).expect("apply");
        assert!(res.stepped);
        assert_eq!(res.memo_count, 1);
        assert_eq!(res.memos["A10"][0].id, "p655");
        assert_eq!(res.memos["A10"][0].topic, "Scope");
        assert_eq!(res.memos["A10"][0].text, "Install deck");
        assert_eq!(
            res.step_descs["A10"],
            vec![Some("Fit".to_owned()), Some("Weld".to_owned())]
        );
    }
}
