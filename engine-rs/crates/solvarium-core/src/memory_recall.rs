//! Episodic memory inverted-index retrieval, scoring, formatting, and reranking
//! (port of `app/src/agent/memory/recall.ts`).

use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::memory_similarity::{
    MemoryKpiSnapshot, ProjectClassSignature, SEED_W, class_key, class_sim, gain_of,
    outcome_weight, tokenize,
};

const DAY_MS: f64 = 86_400_000.0;
const MIN_CLASS: f64 = 0.2;
const MIN_BEST_CLASS: f64 = 0.5;
const GAIN_SCALE: f64 = 6.0;
const OP_MULT: f64 = 1.5;

/// Stored edit payload inside a memory record.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct MemoryEditPayload {
    pub op: String,
    pub v: Value,
    pub s: String,
    pub m: String,
}

/// Stored episodic memory record (matching `MemoryStoredRecord` in `recall.ts`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct MemoryStoredRecord {
    pub id: String,
    pub c: ProjectClassSignature,
    pub q: String,
    #[serde(default)]
    pub sc: Vec<String>,
    pub ed: MemoryEditPayload,
    #[serde(default)]
    pub kb: Option<MemoryKpiSnapshot>,
    #[serde(default)]
    pub ka: Option<MemoryKpiSnapshot>,
    #[serde(default)]
    pub u: String,
    pub out: String,
    pub src: String,
    #[serde(default)]
    pub t: Option<f64>,
    #[serde(default)]
    pub lid: Option<String>,
    #[serde(default)]
    pub why: Option<String>,
    #[serde(default)]
    pub tk: Vec<String>,
    #[serde(default)]
    pub g: Option<f64>,
    #[serde(default)]
    pub w: f64,
    #[serde(default)]
    pub ck: String,
    #[serde(default)]
    pub ek: String,
    #[serde(default)]
    pub i: usize,
    #[serde(default)]
    pub ci: usize,
}

/// View-layer edit representation.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct MemoryViewEdit {
    pub op: String,
    pub value: Value,
    pub scope: String,
    pub summary: String,
}

/// Finish before/after summary.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct MemoryFinishSpan {
    pub before: f64,
    pub after: f64,
    pub unit: String,
}

/// KPI before/after pair.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct MemoryKpiPair {
    pub before: Option<MemoryKpiSnapshot>,
    pub after: Option<MemoryKpiSnapshot>,
}

/// Agent-facing view of a memory record.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct MemoryViewRecord {
    pub id: String,
    pub outcome: String,
    pub source: String,
    pub request: String,
    pub scope: Vec<String>,
    pub edit: MemoryViewEdit,
    pub cls: ProjectClassSignature,
    pub gain: Option<f64>,
    pub finish: Option<MemoryFinishSpan>,
    pub kpi: MemoryKpiPair,
    pub why: String,
    pub lid: Option<String>,
    pub t: Option<f64>,
}

/// Scored memory hit returned by [`with_score`] and [`apply_rerank`].
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ScoredMemoryHit {
    #[serde(flatten)]
    pub record: MemoryViewRecord,
    pub score: f64,
}

/// Memory reference item matching `memoryRefs`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MemoryRefItem {
    pub kind: String,
    pub id: String,
    pub label: String,
}

/// Raw hit returned by [`MemoryIndex::recall`] and [`MemoryIndex::best`].
#[derive(Debug, Clone, PartialEq)]
pub struct RawScoredHit {
    pub r: MemoryStoredRecord,
    pub s: f64,
    pub key: String,
}

fn r6(x: f64) -> f64 {
    (x * 1e6).round() / 1e6
}

fn recency(t: Option<f64>, now: Option<f64>) -> f64 {
    match t {
        None => 1.0,
        Some(ts) => {
            let now_val = now.unwrap_or(ts);
            let age = (now_val - ts).max(0.0);
            0.5_f64.powf(age / (365.0 * DAY_MS)).max(0.3)
        }
    }
}

/// Retention score used for eviction (`keepScore` in `recall.ts`).
#[must_use]
pub fn keep_score(w: f64, g: Option<f64>, t: Option<f64>, now: f64) -> f64 {
    w * (1.0 + g.unwrap_or(0.0).max(0.0)) * recency(t, Some(now))
}

fn val_to_key_str(v: &Value) -> String {
    match v {
        Value::Null => "null".to_string(),
        Value::Bool(b) => b.to_string(),
        Value::Number(n) => {
            if let Some(f) = n.as_f64() {
                if f.fract() == 0.0 && f.abs() < 1e15 {
                    format!("{}", f as i64)
                } else {
                    format!("{f}")
                }
            } else {
                n.to_string()
            }
        }
        Value::String(s) => s.clone(),
        other => other.to_string(),
    }
}

/// Populate derived fields (`tk`, `g`, `w`, `ck`, `ek`) on a stored memory record (`derive`).
pub fn derive(r: &mut MemoryStoredRecord) {
    let mut joined = Vec::with_capacity(r.sc.len() + 2);
    joined.push(r.q.as_str());
    for s in &r.sc {
        joined.push(s.as_str());
    }
    joined.push(r.ed.s.as_str());
    let mut tk = tokenize(&joined.join(" "));
    tk.push(format!("op:{}", r.ed.op));
    r.tk = tk;
    r.g = gain_of(r.kb.as_ref(), r.ka.as_ref());
    r.w = if r.src == "seed" {
        SEED_W
    } else {
        outcome_weight(&r.out)
    };
    r.ck = class_key(&r.c);
    r.ek = format!(
        "{}|{}|{}",
        r.ed.op,
        val_to_key_str(&r.ed.v),
        tokenize(&r.ed.s).join(",")
    );
}

/// Convert a stored memory record to its agent-facing view (`view` in `recall.ts`).
#[must_use]
pub fn view(r: &MemoryStoredRecord) -> MemoryViewRecord {
    let finish = match (
        r.kb.as_ref().and_then(|k| k.finish),
        r.ka.as_ref().and_then(|k| k.finish),
    ) {
        (Some(b), Some(a)) if b.is_finite() && a.is_finite() => Some(MemoryFinishSpan {
            before: b,
            after: a,
            unit: r.u.clone(),
        }),
        _ => None,
    };
    MemoryViewRecord {
        id: r.id.clone(),
        outcome: r.out.clone(),
        source: r.src.clone(),
        request: r.q.clone(),
        scope: r.sc.clone(),
        edit: MemoryViewEdit {
            op: r.ed.op.clone(),
            value: r.ed.v.clone(),
            scope: r.ed.s.clone(),
            summary: r.ed.m.clone(),
        },
        cls: r.c.clone(),
        gain: r.g,
        finish,
        kpi: MemoryKpiPair {
            before: r.kb.clone(),
            after: r.ka.clone(),
        },
        why: r.why.clone().unwrap_or_default(),
        lid: r.lid.clone(),
        t: r.t,
    }
}

fn before_hit(a: &RawScoredHit, b: &RawScoredHit) -> bool {
    a.s > b.s || (a.s == b.s && a.r.id < b.r.id)
}

fn offer(top: &mut Vec<RawScoredHit>, k: usize, item: RawScoredHit) {
    if k == 0 {
        return;
    }
    if top.len() >= k
        && let Some(last) = top.last()
        && !before_hit(&item, last)
    {
        return;
    }
    if let Some(j) = top.iter().position(|t| t.key == item.key) {
        if !before_hit(&item, &top[j]) {
            return;
        }
        top.remove(j);
    }
    let mut p = top.len();
    while p > 0 && before_hit(&item, &top[p - 1]) {
        p -= 1;
    }
    top.insert(p, item);
    if top.len() > k {
        top.pop();
    }
}

fn qualifies(r: &MemoryStoredRecord) -> bool {
    r.out == "accepted" && r.g.unwrap_or(0.0) > 0.0
}

fn cmp_by_gain(a: &MemoryStoredRecord, b: &MemoryStoredRecord) -> std::cmp::Ordering {
    let ag = a.g.unwrap_or(0.0);
    let bg = b.g.unwrap_or(0.0);
    bg.partial_cmp(&ag)
        .unwrap_or(std::cmp::Ordering::Equal)
        .then_with(|| a.id.cmp(&b.id))
}

/// Inverted token index + class-similarity weighted episodic memory retriever.
#[derive(Debug, Default)]
pub struct MemoryIndex {
    recs: Vec<MemoryStoredRecord>,
    post: HashMap<String, Vec<usize>>,
    pos: Vec<usize>,
    classes: HashMap<String, usize>,
    cls_list: Vec<ProjectClassSignature>,
}

impl MemoryIndex {
    /// Create an empty index.
    #[must_use]
    pub fn new() -> Self {
        Self::default()
    }

    fn link(&mut self, idx: usize) {
        let tk = self.recs[idx].tk.clone();
        let ck = self.recs[idx].ck.clone();
        let c = self.recs[idx].c.clone();
        for t in tk {
            self.post.entry(t).or_default().push(idx);
        }
        let ci = if let Some(&existing) = self.classes.get(&ck) {
            existing
        } else {
            let next = self.cls_list.len();
            self.classes.insert(ck, next);
            self.cls_list.push(c);
            next
        };
        self.recs[idx].ci = ci;
    }

    /// Rebuild the index from `list` (`rebuild` in `recall.ts`).
    pub fn rebuild(&mut self, mut list: Vec<MemoryStoredRecord>) {
        self.post.clear();
        self.classes.clear();
        self.cls_list.clear();
        for (i, r) in list.iter_mut().enumerate() {
            r.i = i;
        }
        self.recs = list;
        for idx in 0..self.recs.len() {
            self.link(idx);
        }
        let mut pos: Vec<usize> = (0..self.recs.len())
            .filter(|&i| qualifies(&self.recs[i]))
            .collect();
        pos.sort_by(|&a, &b| cmp_by_gain(&self.recs[a], &self.recs[b]));
        self.pos = pos;
    }

    /// Add one record to the index (`add` in `recall.ts`).
    pub fn add(&mut self, mut r: MemoryStoredRecord) {
        let idx = self.recs.len();
        r.i = idx;
        let q = qualifies(&r);
        self.recs.push(r);
        self.link(idx);
        if q {
            let pos = self
                .pos
                .binary_search_by(|&other| cmp_by_gain(&self.recs[other], &self.recs[idx]))
                .unwrap_or_else(|e| e);
            self.pos.insert(pos, idx);
        }
    }

    /// Recall top-`k` relevant records for `(cls, tokens)` (`recall` in `recall.ts`).
    #[must_use]
    pub fn recall(
        &self,
        cls: &ProjectClassSignature,
        tokens: &[String],
        k: usize,
        now: Option<f64>,
        exclude: Option<&[String]>,
    ) -> Vec<RawScoredHit> {
        let n = self.recs.len();
        if n == 0 || k == 0 {
            return Vec::new();
        }
        let mut lists: Vec<(&[usize], f64)> = Vec::new();
        let mut den = 0.0;
        let mut seen_tok = HashSet::new();
        for t in tokens {
            if !seen_tok.insert(t.as_str()) {
                continue;
            }
            let Some(l) = self.post.get(t) else {
                continue;
            };
            if n > 50 && (l.len() as f64) > 0.6 * (n as f64) {
                continue;
            }
            let mult = if t.starts_with("op:") { OP_MULT } else { 1.0 };
            let w = (1.0 + (n as f64) / (l.len() as f64)).ln() * mult;
            lists.push((l.as_slice(), w));
            den += w;
        }
        if den == 0.0 {
            return Vec::new();
        }

        let mut scratch = vec![0.0f64; n];
        let mut touched: Vec<usize> = Vec::new();
        for (l, w) in lists {
            for &idx in l {
                if scratch[idx] == 0.0 {
                    touched.push(idx);
                }
                scratch[idx] += w;
            }
        }

        let mut sims = vec![-1.0f64; self.cls_list.len()];
        let mut top: Vec<RawScoredHit> = Vec::new();
        let skip: Option<HashSet<&str>> = exclude
            .filter(|e| !e.is_empty())
            .map(|e| e.iter().map(String::as_str).collect());

        for idx in touched {
            let r = &self.recs[idx];
            let cover = scratch[idx] / den;
            let mut cs = sims[r.ci];
            if cs < 0.0 {
                cs = class_sim(cls, &r.c);
                sims[r.ci] = cs;
            }
            if cs < MIN_CLASS {
                continue;
            }
            if let (Some(sk), Some(lid)) = (&skip, r.lid.as_deref())
                && sk.contains(lid)
            {
                continue;
            }
            let g_boost = 1.0 + (r.g.unwrap_or(0.0).max(0.0) * GAIN_SCALE).min(1.0);
            let s = cs * (0.15 + 0.85 * cover) * r.w * recency(r.t, now) * g_boost;
            if top.len() >= k
                && let Some(last) = top.last()
                && s < last.s
            {
                continue;
            }
            offer(
                &mut top,
                k,
                RawScoredHit {
                    r: r.clone(),
                    s,
                    key: format!("{}{}{}", r.ek, r.ck, r.out),
                },
            );
        }
        top
    }

    /// Best positive-gain accepted edits on similar projects (`best` in `recall.ts`).
    #[must_use]
    pub fn best(
        &self,
        cls: &ProjectClassSignature,
        k: usize,
        now: Option<f64>,
        op: Option<&str>,
    ) -> Vec<RawScoredHit> {
        if k == 0 {
            return Vec::new();
        }
        let mut sims = vec![-1.0f64; self.cls_list.len()];
        let mut top: Vec<RawScoredHit> = Vec::new();
        for &idx in &self.pos {
            let r = &self.recs[idx];
            let rg = r.g.unwrap_or(0.0);
            if top.len() >= k
                && let Some(last) = top.last()
                && rg < last.s
            {
                break;
            }
            if let Some(o) = op
                && !o.is_empty()
                && r.ed.op != o
            {
                continue;
            }
            let mut cs = sims[r.ci];
            if cs < 0.0 {
                cs = class_sim(cls, &r.c);
                sims[r.ci] = cs;
            }
            if cs < MIN_BEST_CLASS {
                continue;
            }
            let s = cs * r.w * recency(r.t, now) * rg;
            if top.len() >= k
                && let Some(last) = top.last()
                && s < last.s
            {
                continue;
            }
            offer(
                &mut top,
                k,
                RawScoredHit {
                    r: r.clone(),
                    s,
                    key: r.ek.clone(),
                },
            );
        }
        top
    }
}

/// Convert a raw hit to a [`ScoredMemoryHit`] with 6-decimal rounded score (`withScore`).
#[must_use]
pub fn with_score(hit: &RawScoredHit) -> ScoredMemoryHit {
    ScoredMemoryHit {
        record: view(&hit.r),
        score: r6(hit.s),
    }
}

fn eng_label(eng: &str) -> &'static str {
    match eng {
        "airl" => "AIRL",
        "spider" => "Spider RSC",
        "none" => "CPM",
        _ => "",
    }
}

fn pct_str(g: f64) -> String {
    let sign = if g > 0.0 { "−" } else { "+" };
    let val = ((g * 1000.0).round() / 10.0).abs();
    if val.fract() == 0.0 {
        format!("{sign}{} %", val as i64)
    } else {
        format!("{sign}{val} %")
    }
}

fn fmt_num(f: f64) -> String {
    if f.fract() == 0.0 && f.abs() < 1e15 {
        format!("{}", f as i64)
    } else {
        format!("{f}")
    }
}

/// Format a one-line memory summary (`memoryLine` in `recall.ts`).
#[must_use]
pub fn memory_line(h: &MemoryViewRecord) -> String {
    let eng = eng_label(&h.cls.eng);
    let typ = if h.cls.size == "any" {
        h.cls.project_type.clone()
    } else {
        format!("{}/{}", h.cls.project_type, h.cls.size)
    };
    let where_str = if eng.is_empty() {
        typ
    } else {
        format!("{eng} {typ}")
    };
    let what = if !h.request.is_empty() {
        h.request.as_str()
    } else if !h.edit.summary.is_empty() {
        h.edit.summary.as_str()
    } else {
        h.edit.op.as_str()
    };
    let what_clip: String = what.chars().take(60).collect();
    let f = if let Some(fin) = h.finish.as_ref().filter(|x| x.unit != "idx") {
        format!(
            "finish {}{} → {}{} ({})",
            fmt_num(fin.before),
            fin.unit,
            fmt_num(fin.after),
            fin.unit,
            pct_str(h.gain.unwrap_or(0.0))
        )
    } else if let Some(g) = h.gain {
        format!("typically {} on the finish", pct_str(g))
    } else {
        String::new()
    };
    let tag = if h.source == "seed" {
        " [best practice]".to_string()
    } else if h.outcome != "accepted" {
        format!(" [{}]", h.outcome)
    } else {
        String::new()
    };
    if f.is_empty() {
        format!("Earlier on similar projects · {where_str} · {what_clip}{tag}")
    } else {
        format!("Earlier on similar projects · {where_str} · {what_clip} → {f}{tag}")
    }
}

/// Convert hits to reference items (`memoryRefs` in `recall.ts`).
#[must_use]
pub fn memory_refs(hits: &[MemoryViewRecord]) -> Vec<MemoryRefItem> {
    hits.iter()
        .map(|h| MemoryRefItem {
            kind: "memory".to_string(),
            id: h.id.clone(),
            label: memory_line(h).replacen("Earlier on similar projects · ", "", 1),
        })
        .collect()
}

/// Blend memory scores with external reranker scores (`applyRerank` in `recall.ts`).
#[must_use]
pub fn apply_rerank(
    hits: &[ScoredMemoryHit],
    scores: Option<&HashMap<String, f64>>,
    k: Option<usize>,
    mix: f64,
) -> Vec<ScoredMemoryHit> {
    if hits.is_empty() {
        return Vec::new();
    }
    let m = if mix.is_finite() {
        mix.clamp(0.0, 1.0)
    } else {
        0.5
    };
    let top = hits.iter().map(|h| h.score).fold(1e-9_f64, f64::max);
    let mut out: Vec<ScoredMemoryHit> = hits
        .iter()
        .map(|h| {
            let base = h.score / top;
            let j = scores
                .and_then(|map| map.get(&h.record.id).copied())
                .filter(|v| v.is_finite())
                .map_or(base, |v| v.clamp(0.0, 1.0));
            let mut copy = h.clone();
            copy.score = r6((1.0 - m) * base + m * j);
            copy
        })
        .collect();
    out.sort_by(|a, b| {
        b.score
            .partial_cmp(&a.score)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| a.record.id.cmp(&b.record.id))
    });
    if let Some(lim) = k {
        out.truncate(lim);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn derives_recalls_and_reranks_memory() {
        let cls = ProjectClassSignature {
            project_type: "offshore".into(),
            size: "s".into(),
            cal: "7d".into(),
            eng: "airl".into(),
        };
        let mut rec = MemoryStoredRecord {
            id: "m1".into(),
            c: cls.clone(),
            q: "Add crew to topside lift".into(),
            sc: vec!["topside".into()],
            ed: MemoryEditPayload {
                op: "set_resource".into(),
                v: json!(2),
                s: "topside".into(),
                m: "Add 2 crew".into(),
            },
            kb: Some(MemoryKpiSnapshot {
                finish: Some(100.0),
                ..Default::default()
            }),
            ka: Some(MemoryKpiSnapshot {
                finish: Some(90.0),
                ..Default::default()
            }),
            u: "d".into(),
            out: "accepted".into(),
            src: "user".into(),
            t: Some(1_700_000_000_000.0),
            lid: None,
            why: None,
            tk: Vec::new(),
            g: None,
            w: 0.0,
            ck: String::new(),
            ek: String::new(),
            i: 0,
            ci: 0,
        };
        derive(&mut rec);
        let mut idx = MemoryIndex::new();
        idx.rebuild(vec![rec]);
        let hits = idx.recall(
            &cls,
            &["topside".into(), "op:set_resource".into()],
            5,
            Some(1_700_000_000_000.0),
            None,
        );
        assert_eq!(hits.len(), 1);
        let scored = with_score(&hits[0]);
        assert!(memory_line(&scored.record).contains("finish 100d → 90d (−10 %)"));
    }
}
