//! Pure Rust port of `app/src/agent/catalogue.ts`.
//!
//! Feature-catalogue search, question detection (`is_feature_question`, `is_here`),
//! ranked matching (`find_feature`), drive splits (`drive_splits`), and hallucinated
//! screen-ID detection (`unknown_features`).

use std::collections::{BTreeSet, HashSet};

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct CatalogueWhere {
    #[serde(default)]
    pub menu: Vec<String>,
    pub group: Option<String>,
    pub key: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct CatalogueNeeds {
    #[serde(default)]
    pub schedule: bool,
    pub role: Option<String>,
    pub gated: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct CatalogueOpen {
    pub window: Option<String>,
    pub command: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CatalogueLock {
    pub tag: String,
    pub tip: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CatalogueRecord {
    pub id: String,
    pub name: String,
    pub purpose: String,
    #[serde(default)]
    pub where_info: CatalogueWhere,
    #[serde(default)]
    pub needs: CatalogueNeeds,
    #[serde(default)]
    pub open: CatalogueOpen,
    #[serde(default)]
    pub keywords: Vec<String>,
    #[serde(default = "default_en")]
    pub lang: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub en: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub locked: Option<CatalogueLock>,
}

fn default_en() -> String {
    "en".to_string()
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct FeatureCatalogue {
    pub lang: String,
    pub records: Vec<CatalogueRecord>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct FeatureHit {
    pub id: String,
    pub score: i32,
    pub why: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DriveSplit {
    pub id: String,
    pub edit: String,
}

const STOP_WORDS: &[&str] = &[
    "where",
    "how",
    "what",
    "which",
    "who",
    "when",
    "why",
    "is",
    "are",
    "was",
    "do",
    "does",
    "did",
    "can",
    "could",
    "should",
    "i",
    "we",
    "you",
    "me",
    "my",
    "our",
    "your",
    "the",
    "a",
    "an",
    "to",
    "of",
    "in",
    "on",
    "at",
    "for",
    "with",
    "from",
    "by",
    "it",
    "its",
    "this",
    "that",
    "there",
    "here",
    "find",
    "set",
    "setting",
    "open",
    "see",
    "use",
    "using",
    "change",
    "make",
    "get",
    "add",
    "show",
    "screen",
    "window",
    "feature",
    "tab",
    "tool",
    "page",
    "menu",
    "and",
    "or",
    "app",
    "please",
    "want",
    "need",
    "go",
    "run",
    "list",
    "about",
    "into",
    "up",
    "called",
    "kind",
    "thing",
    "things",
    "way",
    "di",
    "mana",
    "bagaimana",
    "cara",
    "apa",
    "itu",
    "saya",
    "kita",
    "yang",
    "untuk",
    "ke",
    "dari",
    "dan",
    "atau",
    "buka",
    "atur",
    "mengatur",
    "ini",
    "layar",
    "fitur",
    "ada",
];

fn stem(w: &str) -> String {
    if w.len() > 4 && w.ends_with("ies") {
        format!("{}y", &w[..w.len() - 3])
    } else if w.len() > 3
        && w.ends_with('s')
        && !(w.ends_with("ss") || w.ends_with("is") || w.ends_with("us"))
    {
        w[..w.len() - 1].to_string()
    } else {
        w.to_string()
    }
}

fn cat_words(s: &str) -> Vec<String> {
    s.to_ascii_lowercase()
        .split(|c: char| !c.is_ascii_alphanumeric())
        .filter(|w| !w.is_empty() && !STOP_WORDS.contains(w))
        .map(stem)
        .collect()
}

fn is_screen_id(id: &str) -> bool {
    let b = id.as_bytes();
    b.len() >= 2 && matches!(b[0], b'F' | b'U') && b[1].is_ascii_digit()
}

fn contains_upper_word(haystack_upper: &str, word: &str) -> bool {
    let hb = haystack_upper.as_bytes();
    let mut start = 0;
    while let Some(pos) = haystack_upper[start..].find(word) {
        let abs = start + pos;
        let end = abs + word.len();
        let left = abs == 0 || !hb[abs - 1].is_ascii_alphanumeric() && hb[abs - 1] != b'_';
        let right = end == hb.len() || !hb[end].is_ascii_alphanumeric() && hb[end] != b'_';
        if left && right {
            return true;
        }
        start = abs + 1;
    }
    false
}

/// Detect whether `msg` asks about a feature/screen (EN & ID), excluding `#` mentions.
#[must_use]
pub fn is_feature_question(msg: &str) -> bool {
    if msg.contains('#') {
        return false;
    }
    let lo = msg.to_ascii_lowercase();
    for seg in lo.split(['.', '?', '!']) {
        let t = seg.trim_start();
        let words: Vec<&str> = t.split_whitespace().take(3).collect();
        let Some(&w0) = words.first() else {
            continue;
        };
        let w1 = words.get(1).copied().unwrap_or("");
        if w0 == "where" || w0 == "open" || w0 == "bagaimana" || w0 == "cara" || w0 == "buka" {
            return true;
        }
        if w0 == "how" && !matches!(w1, "many" | "much" | "long" | "far" | "old") {
            return true;
        }
        if w0 == "what's" || (w0 == "what" && matches!(w1, "is" | "are" | "does")) {
            return true;
        }
        if w0 == "which"
            && matches!(
                w1,
                "screen" | "window" | "feature" | "tab" | "tool" | "menu"
            )
        {
            return true;
        }
        if w0 == "is" && w1 == "there" && matches!(words.get(2).copied(), Some("a" | "an")) {
            return true;
        }
        if w0 == "di" && w1 == "mana" || w0 == "dimana" {
            return true;
        }
        if w0 == "apa" && matches!(w1, "itu" | "fungsi" | "guna" | "kegunaan") {
            return true;
        }
    }
    false
}

/// Detect deictic "this screen / window / here / layar ini / di sini" references.
#[must_use]
pub fn is_here(msg: &str) -> bool {
    let lo = msg.to_ascii_lowercase();
    let toks: Vec<&str> = lo
        .split(|c: char| !c.is_ascii_alphanumeric())
        .filter(|s| !s.is_empty())
        .collect();
    for i in 0..toks.len() {
        if toks[i] == "here" {
            return true;
        }
        if i + 1 < toks.len() {
            if matches!(toks[i], "this" | "current")
                && matches!(
                    toks[i + 1],
                    "screen" | "window" | "tab" | "page" | "panel" | "feature" | "view"
                )
            {
                return true;
            }
            if matches!(
                toks[i],
                "layar" | "jendela" | "tab" | "halaman" | "panel" | "fitur"
            ) && toks[i + 1] == "ini"
            {
                return true;
            }
            if toks[i] == "di" && toks[i + 1] == "sini" {
                return true;
            }
        }
    }
    lo.contains("disini")
}

/// Rank catalogue records matching `query` (highest score first, ties by id).
#[must_use]
pub fn find_feature(cat: &FeatureCatalogue, query: &str) -> Vec<FeatureHit> {
    let mut q: HashSet<String> = cat_words(query).into_iter().collect();
    let lo = query.to_ascii_lowercase();
    if [
        "come back",
        "send back",
        "get back",
        "bring back",
        "put back",
    ]
    .iter()
    .any(|p| lo.contains(p))
    {
        q.remove("back");
    }
    let raw_upper = query.to_ascii_uppercase();
    let mut hits = Vec::new();

    for r in &cat.records {
        let mut name_words: HashSet<String> = cat_words(&r.name).into_iter().collect();
        if let Some(ref en) = r.en {
            name_words.extend(cat_words(en));
        }
        let kw_set: HashSet<&str> = r.keywords.iter().map(String::as_str).collect();
        let mut why: BTreeSet<String> = BTreeSet::new();
        let mut score = if is_screen_id(&r.id) && contains_upper_word(&raw_upper, &r.id) {
            why.insert(r.id.clone());
            10
        } else {
            0
        };
        let kw_w = if r.open.window.is_some() { 2 } else { 1 };
        for w in &q {
            if name_words.contains(w) {
                score += 3;
                why.insert(w.clone());
            } else if kw_set.contains(w.as_str()) {
                score += kw_w;
                why.insert(w.clone());
            }
        }
        let whole_name_asked = [&Some(r.name.clone()), &r.en].iter().any(|opt| {
            opt.as_ref().is_some_and(|n| {
                let nw = cat_words(n);
                !nw.is_empty() && nw.iter().all(|w| q.contains(w))
            })
        });
        if whole_name_asked {
            score += 2;
        }
        if score > 0 {
            hits.push(FeatureHit {
                id: r.id.clone(),
                score,
                why: why.into_iter().collect::<Vec<_>>().join(" "),
            });
        }
    }

    hits.sort_by(|a, b| b.score.cmp(&a.score).then_with(|| a.id.cmp(&b.id)));
    hits
}

/// Extract screen IDs (`F\d{2,3}` / `U\d{2,3}`) mentioned in `text` that are not in `cat`.
#[must_use]
pub fn unknown_features(cat: &FeatureCatalogue, text: &str) -> Vec<String> {
    let have: HashSet<&str> = cat.records.iter().map(|r| r.id.as_str()).collect();
    let mut bad = BTreeSet::new();
    let bytes = text.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        let left_ok = i == 0 || (!bytes[i - 1].is_ascii_alphanumeric() && bytes[i - 1] != b'_');
        if left_ok && matches!(bytes[i], b'F' | b'U') {
            let mut j = i + 1;
            while j < bytes.len() && bytes[j].is_ascii_digit() {
                j += 1;
            }
            let dlen = j - (i + 1);
            let right_ok =
                j == bytes.len() || (!bytes[j].is_ascii_alphanumeric() && bytes[j] != b'_');
            if (2..=3).contains(&dlen) && right_ok {
                let id = &text[i..j];
                if !have.contains(id) {
                    bad.insert(id.to_string());
                }
                i = j;
                continue;
            }
        }
        i += 1;
    }
    bad.into_iter().collect()
}

/// Split compound `"open <feature> and|then|, <edit>"` commands into openable screen + edit pairs.
#[must_use]
pub fn drive_splits(cat: &FeatureCatalogue, msg: &str) -> Vec<DriveSplit> {
    let trimmed = msg.trim_start();
    let lo = trimmed.to_ascii_lowercase();
    let rest_offset = if let Some(after) = lo.strip_prefix("please ") {
        let inner = after.trim_start();
        if let Some(a2) = inner
            .strip_prefix("open ")
            .or_else(|| inner.strip_prefix("buka "))
        {
            trimmed.len() - a2.len()
        } else {
            return Vec::new();
        }
    } else if let Some(a2) = lo
        .strip_prefix("open ")
        .or_else(|| lo.strip_prefix("buka "))
    {
        trimmed.len() - a2.len()
    } else {
        return Vec::new();
    };

    let mut rest = &trimmed[rest_offset..];
    if rest.to_ascii_lowercase().starts_with("the ") {
        rest = &rest[4..];
    }

    let mut out = Vec::new();
    let seps = [
        " and then ",
        " then ",
        " and ",
        " dan ",
        " lalu ",
        ", then ",
        ", lalu ",
        ",",
    ];
    let rest_lo = rest.to_ascii_lowercase();
    for sep in seps {
        let mut start = 0;
        while let Some(pos) = rest_lo[start..].find(sep) {
            let abs = start + pos;
            let feat_part = &rest[..abs];
            let edit = rest[abs + sep.len()..].trim();
            if !edit.is_empty()
                && let Some(h) = find_feature(cat, feat_part).first()
                && h.score >= 3
                && let Some(r) = cat.records.iter().find(|x| x.id == h.id)
                && r.locked.is_none()
                && r.needs.gated.is_none()
                && r.open.window.is_some()
            {
                let ds = DriveSplit {
                    id: r.id.clone(),
                    edit: edit.to_string(),
                };
                if !out.contains(&ds) {
                    out.push(ds);
                }
            }
            start = abs + sep.len();
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_features_and_unknown_ids() {
        let cat = FeatureCatalogue {
            lang: "en".to_string(),
            records: vec![CatalogueRecord {
                id: "F209".to_string(),
                name: "Baselines Manager".to_string(),
                purpose: "Manage baselines.".to_string(),
                where_info: CatalogueWhere::default(),
                needs: CatalogueNeeds::default(),
                open: CatalogueOpen {
                    window: Some("F209".to_string()),
                    command: None,
                },
                keywords: vec!["baseline".to_string(), "compare".to_string()],
                lang: "en".to_string(),
                en: None,
                locked: None,
            }],
        };
        assert!(is_feature_question("Where is Baselines Manager?"));
        assert!(!is_feature_question("Show #A10 float"));
        assert!(is_here("What is this screen?"));
        let hits = find_feature(&cat, "Where is baselines?");
        assert_eq!(hits[0].id, "F209");
        assert_eq!(unknown_features(&cat, "Open F209 and F999"), vec!["F999"]);
        let splits = drive_splits(&cat, "Open Baselines Manager and add 5d");
        assert_eq!(splits.len(), 1);
        assert_eq!(splits[0].id, "F209");
        assert_eq!(splits[0].edit, "add 5d");
    }
}
