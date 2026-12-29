//! Pure Rust port of `app/src/agent/brain.ts`.
//! Knowledge network graph construction over projects and lessons
//! (`chip_node_ids`, `build_brain`, `local_graph`, `refs_for`, `scope_lessons`).

use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct BrainNode {
    pub id: String,
    pub kind: String,
    pub label: String,
    pub degree: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct BrainEdge {
    pub s: String,
    pub t: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Brain {
    pub nodes: Vec<BrainNode>,
    pub edges: Vec<BrainEdge>,
}

fn slice_chars(s: &str, max_chars: usize) -> String {
    s.chars().take(max_chars).collect()
}

fn str_or_empty(v: Option<&Value>) -> String {
    match v {
        Some(Value::String(s)) => s.clone(),
        Some(Value::Number(n)) => n.to_string(),
        _ => String::new(),
    }
}

/// Convert agent mention chips into canonical brain node IDs (deduplicated, order-preserving).
#[must_use]
pub fn chip_node_ids(code: &str, chips: &[Value]) -> Vec<String> {
    let mut out = Vec::new();
    let mut seen = HashSet::new();
    let mut push = |id: String| {
        if seen.insert(id.clone()) {
            out.push(id);
        }
    };
    for c in chips {
        let kind = c.get("kind").and_then(Value::as_str).unwrap_or("");
        let id = str_or_empty(c.get("id"));
        let label = str_or_empty(c.get("label"));
        let name = if label.is_empty() { id.clone() } else { label };
        match kind {
            "wbs" => push(format!("w:{code}/{id}")),
            "activity" => push(format!("a:{code}/{id}")),
            "resource" => push(format!("r:{}", name.to_lowercase())),
            _ => {}
        }
        push(format!("n:{}", name.to_lowercase()));
    }
    out
}

struct BrainBuilder {
    nodes: Vec<BrainNode>,
    idx_by_id: HashMap<String, usize>,
    edges: Vec<BrainEdge>,
    seen_edges: HashSet<(usize, usize)>,
}

impl BrainBuilder {
    fn new() -> Self {
        Self {
            nodes: Vec::with_capacity(32),
            idx_by_id: HashMap::with_capacity(32),
            edges: Vec::with_capacity(32),
            seen_edges: HashSet::with_capacity(32),
        }
    }

    fn add_node(&mut self, id: String, kind: &str, label: String) -> String {
        if !self.idx_by_id.contains_key(&id) {
            let idx = self.nodes.len();
            self.nodes.push(BrainNode {
                id: id.clone(),
                kind: kind.to_string(),
                label,
                degree: 0,
            });
            self.idx_by_id.insert(id.clone(), idx);
        }
        id
    }

    fn add_edge(&mut self, s: &str, t: &str) {
        let (Some(&si), Some(&ti)) = (self.idx_by_id.get(s), self.idx_by_id.get(t)) else {
            return;
        };
        if !self.seen_edges.insert((si, ti)) {
            return;
        }
        self.edges.push(BrainEdge {
            s: s.to_string(),
            t: t.to_string(),
        });
        self.nodes[si].degree += 1;
        self.nodes[ti].degree += 1;
    }
}

/// Build the full cross-project knowledge graph from project entries and lessons.
#[must_use]
pub fn build_brain(entries: &[Value], lessons: &[Value]) -> Brain {
    let mut b = BrainBuilder::new();

    for entry in entries {
        let code = entry.get("code").and_then(Value::as_str).unwrap_or("");
        let name = entry
            .get("name")
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty())
            .unwrap_or(code);
        let version_opt = entry.get("version").and_then(Value::as_str);
        let version_key = version_opt.unwrap_or("undefined");
        let version_label = version_opt.filter(|s| !s.is_empty()).unwrap_or("current");

        let p = b.add_node(format!("p:{code}"), "project", name.to_string());
        let v = b.add_node(
            format!("v:{code}/{version_key}"),
            "version",
            version_label.to_string(),
        );
        b.add_edge(&p, &v);

        let project = entry.get("project");
        let resources = project
            .and_then(|pr| pr.get("resources"))
            .and_then(Value::as_array)
            .map_or(&[][..], Vec::as_slice);
        let activities = project
            .and_then(|pr| pr.get("activities"))
            .and_then(Value::as_array)
            .map_or(&[][..], Vec::as_slice);

        let mut res_name_map: HashMap<String, String> = HashMap::new();
        for r in resources {
            let rid = str_or_empty(r.get("id"));
            let rname = r
                .get("name")
                .and_then(Value::as_str)
                .filter(|s| !s.is_empty())
                .map(String::from)
                .unwrap_or_else(|| rid.clone());
            res_name_map.insert(rid, rname.clone());
            b.add_node(format!("r:{}", rname.to_lowercase()), "resource", rname);
        }

        for a in activities {
            let aid_raw = str_or_empty(a.get("id"));
            let aname = str_or_empty(a.get("name"));
            let aid = b.add_node(
                format!("a:{code}/{aid_raw}"),
                "activity",
                format!("{aid_raw} {aname}"),
            );
            if let Some(wbs) = a
                .get("wbs")
                .and_then(Value::as_str)
                .filter(|s| !s.is_empty())
            {
                let w = b.add_node(format!("w:{code}/{wbs}"), "wbs", wbs.to_string());
                b.add_edge(&v, &w);
                b.add_edge(&w, &aid);
                let sc = b.add_node(
                    format!("n:{}", wbs.to_lowercase()),
                    "scope",
                    wbs.to_string(),
                );
                b.add_edge(&w, &sc);
            } else {
                b.add_edge(&v, &aid);
            }
            if let Some(req) = a.get("req").and_then(Value::as_object) {
                for rid in req.keys() {
                    let rname = res_name_map
                        .get(rid)
                        .cloned()
                        .unwrap_or_else(|| rid.clone());
                    let rn = b.add_node(format!("r:{}", rname.to_lowercase()), "resource", rname);
                    b.add_edge(&aid, &rn);
                }
            }
        }
        for a in activities {
            let aid_raw = str_or_empty(a.get("id"));
            let target = format!("a:{code}/{aid_raw}");
            if let Some(preds) = a.get("preds").and_then(Value::as_array) {
                for pr in preds {
                    let pid = str_or_empty(pr.get("id"));
                    let src = format!("a:{code}/{pid}");
                    if b.idx_by_id.contains_key(&src) {
                        b.add_edge(&src, &target);
                    }
                }
            }
        }
    }

    for l in lessons {
        let lid = str_or_empty(l.get("id"));
        let lproj = l.get("project").and_then(Value::as_str).unwrap_or("");
        let lreq = l.get("request").and_then(Value::as_str).unwrap_or("");
        let prefix = if lproj.is_empty() {
            String::new()
        } else {
            format!("{lproj} · ")
        };
        let id = b.add_node(
            format!("l:{lid}"),
            "lesson",
            format!("{prefix}{}", slice_chars(lreq, 40)),
        );
        if let Some(lnodes) = l.get("nodes").and_then(Value::as_array) {
            for nval in lnodes {
                let Some(n) = nval.as_str() else {
                    continue;
                };
                if !b.idx_by_id.contains_key(n) {
                    let kind = if n.starts_with("n:") {
                        "scope"
                    } else if n.starts_with("r:") {
                        "resource"
                    } else if n.starts_with("w:") {
                        "wbs"
                    } else {
                        "activity"
                    };
                    let label = match n.find(':') {
                        Some(pos) => n[pos + 1..].to_string(),
                        None => n.to_string(),
                    };
                    b.add_node(n.to_string(), kind, label);
                }
                b.add_edge(&id, n);
            }
        }
    }

    Brain {
        nodes: b.nodes,
        edges: b.edges,
    }
}

/// Extract the k-hop neighborhood around `focus`.
#[must_use]
pub fn local_graph(brain: &Brain, focus: &str, hops: usize) -> Brain {
    let mut keep: HashSet<String> = HashSet::new();
    keep.insert(focus.to_string());
    for _ in 0..hops {
        let mut add = Vec::new();
        for e in &brain.edges {
            if keep.contains(&e.s) {
                add.push(e.t.clone());
            }
            if keep.contains(&e.t) {
                add.push(e.s.clone());
            }
        }
        for id in add {
            keep.insert(id);
        }
    }
    Brain {
        nodes: brain
            .nodes
            .iter()
            .filter(|n| keep.contains(&n.id))
            .cloned()
            .collect(),
        edges: brain
            .edges
            .iter()
            .filter(|e| keep.contains(&e.s) && keep.contains(&e.t))
            .cloned()
            .collect(),
    }
}

fn has_word_dcma(text: &str) -> bool {
    let b = text.as_bytes();
    let needle = b"DCMA";
    let mut i = 0;
    while i + needle.len() <= b.len() {
        if &b[i..i + needle.len()] == needle {
            let left = i == 0 || !(b[i - 1].is_ascii_alphanumeric() || b[i - 1] == b'_');
            let right = i + needle.len() == b.len()
                || !(b[i + needle.len()].is_ascii_alphanumeric() || b[i + needle.len()] == b'_');
            if left && right {
                return true;
            }
        }
        i += 1;
    }
    false
}

/// Build reference chips for a reply turn.
#[must_use]
pub fn refs_for(tag: &Value, chips: &[Value], lessons: &[Value], text: &str) -> Vec<Value> {
    let mut ver_parts = Vec::new();
    if let Some(p) = tag
        .get("project")
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
    {
        ver_parts.push(p.to_string());
    }
    if let Some(v) = tag
        .get("version")
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
    {
        ver_parts.push(v.to_string());
    }
    if let Some(dd) = tag
        .get("dataDate")
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
    {
        ver_parts.push(format!("dd {dd}"));
    }
    let mut refs = vec![json!({ "kind": "version", "label": ver_parts.join(" · ") })];
    for c in chips {
        let kind = c
            .get("kind")
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty())
            .unwrap_or("chip");
        let id = c.get("id").cloned();
        let label = c
            .get("label")
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty())
            .or_else(|| c.get("id").and_then(Value::as_str))
            .unwrap_or("");
        let mut obj = serde_json::Map::new();
        obj.insert("kind".to_string(), json!(kind));
        if let Some(v) = id {
            obj.insert("id".to_string(), v);
        }
        obj.insert("label".to_string(), json!(label));
        refs.push(Value::Object(obj));
    }
    for l in lessons {
        let proj = l
            .get("project")
            .and_then(Value::as_str)
            .unwrap_or("undefined");
        let req = slice_chars(l.get("request").and_then(Value::as_str).unwrap_or(""), 32);
        let impact = l
            .get("impact")
            .and_then(Value::as_str)
            .unwrap_or("undefined");
        let mut obj = serde_json::Map::new();
        obj.insert("kind".to_string(), json!("lesson"));
        if let Some(v) = l.get("id") {
            obj.insert("id".to_string(), v.clone());
        }
        if let Some(v) = l.get("session") {
            obj.insert("session".to_string(), v.clone());
        }
        obj.insert(
            "label".to_string(),
            json!(format!("{proj} · {req} → {impact}")),
        );
        refs.push(Value::Object(obj));
    }
    if has_word_dcma(text) {
        refs.push(json!({ "kind": "check", "label": "DCMA 11 checks" }));
    }
    refs
}

/// Filter lessons relevant to a project scope, newest first, up to `limit`.
#[must_use]
pub fn scope_lessons(
    lessons: &[Value],
    code: &str,
    activities: &[Value],
    limit: usize,
) -> Vec<Value> {
    let mut want: HashSet<String> = HashSet::new();
    for a in activities {
        let aid = str_or_empty(a.get("id"));
        want.insert(format!("a:{code}/{aid}"));
        if let Some(wbs) = a
            .get("wbs")
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty())
        {
            want.insert(format!("w:{code}/{wbs}"));
            want.insert(format!("n:{}", wbs.to_lowercase()));
        }
    }
    let mut filtered: Vec<Value> = lessons
        .iter()
        .filter(|l| {
            let is_risks = l.get("kind").and_then(Value::as_str) == Some("analysis")
                && l.get("record")
                    .and_then(|r| r.get("key"))
                    .and_then(Value::as_str)
                    == Some("risks");
            if is_risks {
                return false;
            }
            l.get("nodes").and_then(Value::as_array).is_some_and(|ns| {
                ns.iter()
                    .any(|n| n.as_str().is_some_and(|s| want.contains(s)))
            })
        })
        .cloned()
        .collect();
    filtered.sort_by(|a, b| {
        let wa = a.get("when").and_then(Value::as_f64).unwrap_or(0.0);
        let wb = b.get("when").and_then(Value::as_f64).unwrap_or(0.0);
        wb.total_cmp(&wa).then_with(|| {
            let ia = str_or_empty(a.get("id"));
            let ib = str_or_empty(b.get("id"));
            ia.cmp(&ib)
        })
    });
    filtered.truncate(limit);
    filtered
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_graph_and_local_neighborhood() {
        let entries = vec![json!({
            "code": "P1",
            "name": "Alpha",
            "version": "R0",
            "project": {
                "resources": [{"id": "R1", "name": "Crane"}],
                "activities": [
                    {"id": "A1", "name": "Lift", "wbs": "Install", "req": {"R1": 1}, "preds": []},
                    {"id": "A2", "name": "Weld", "wbs": "Install", "req": {}, "preds": [{"id": "A1"}]}
                ]
            }
        })];
        let brain = build_brain(&entries, &[]);
        assert!(brain.nodes.iter().any(|n| n.id == "a:P1/A1"));
        let sub = local_graph(&brain, "a:P1/A1", 1);
        assert!(sub.nodes.iter().any(|n| n.id == "a:P1/A2"));
    }

    #[test]
    fn empty_inputs_never_panic() {
        assert!(chip_node_ids("P1", &[]).is_empty());
        assert!(build_brain(&[], &[]).nodes.is_empty());
        assert!(scope_lessons(&[], "P1", &[], 3).is_empty());
    }
}
