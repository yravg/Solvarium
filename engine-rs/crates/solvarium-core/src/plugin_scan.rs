//! Static security scanner for extension packages (port of `app/src/plugins/scan.ts`).
//!
//! Pure Rust scanner implementing all 11 static code rules, SVG script/event-handler checks,
//! and 50 KB base64 blob detection with zero external dependencies and zero panics.

use std::collections::{BTreeMap, HashSet};

use serde::{Deserialize, Serialize};
use serde_json::Value;

const BLOB_CHARS: usize = (50 * 1024_usize).div_ceil(3) * 4;

/// One static security finding.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ScanFinding {
    pub file: String,
    pub line: usize,
    pub rule: String,
}

/// Summary result of [`scan_package`].
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ScanPackageResult {
    pub ok: bool,
    pub findings: Vec<ScanFinding>,
    pub scanned: usize,
}

fn is_word_byte(b: u8) -> bool {
    b.is_ascii_alphanumeric() || b == b'_'
}

fn is_ident_prev(b: &[u8], i: usize) -> bool {
    i > 0 && (is_word_byte(b[i - 1]) || b[i - 1] == b'$' || b[i - 1] == b'.')
}

fn word_before(b: &[u8], i: usize) -> bool {
    i == 0 || !is_word_byte(b[i - 1])
}

fn word_after(b: &[u8], end: usize) -> bool {
    end >= b.len() || !is_word_byte(b[end])
}

fn skip_ws(b: &[u8], mut i: usize) -> usize {
    while i < b.len() && b[i].is_ascii_whitespace() {
        i += 1;
    }
    i
}

fn line_at(text: &str, byte_idx: usize) -> usize {
    text.as_bytes()[..byte_idx.min(text.len())]
        .iter()
        .filter(|&&c| c == b'\n')
        .count()
        + 1
}

fn match_dynamic_import(s: &str) -> Option<usize> {
    let b = s.as_bytes();
    for i in 0..b.len().saturating_sub(6) {
        if word_before(b, i) && b[i..].starts_with(b"import") {
            let k = skip_ws(b, i + 6);
            if k < b.len() && b[k] == b'(' {
                return Some(i);
            }
        }
    }
    None
}

fn match_import_scripts(s: &str) -> Option<usize> {
    let b = s.as_bytes();
    let needle = b"importScripts";
    if b.len() < needle.len() {
        return None;
    }
    for i in 0..=b.len() - needle.len() {
        if word_before(b, i) && word_after(b, i + needle.len()) && &b[i..i + needle.len()] == needle
        {
            return Some(i);
        }
    }
    None
}

fn match_eval_call(s: &str) -> Option<usize> {
    let b = s.as_bytes();
    for i in 0..b.len().saturating_sub(4) {
        if word_before(b, i) && b[i..].starts_with(b"eval") {
            let k = skip_ws(b, i + 4);
            if k < b.len() && b[k] == b'(' {
                return Some(i);
            }
        }
    }
    None
}

fn match_function_ctor(s: &str) -> Option<usize> {
    let b = s.as_bytes();
    for i in 0..b.len() {
        if word_before(b, i) && b[i..].starts_with(b"new") {
            let k = skip_ws(b, i + 3);
            if k > i + 3 && b[k..].starts_with(b"Function") && word_after(b, k + 8) {
                return Some(i);
            }
        }
        if !is_ident_prev(b, i) && b[i..].starts_with(b"Function") {
            let k = skip_ws(b, i + 8);
            if k < b.len() && b[k] == b'(' {
                return Some(i);
            }
        }
    }
    None
}

fn match_constructor_trick(s: &str) -> Option<usize> {
    let b = s.as_bytes();
    for i in 0..b.len() {
        if b[i] == b'.' {
            let k = skip_ws(b, i + 1);
            if b[k..].starts_with(b"constructor") {
                let m = skip_ws(b, k + 11);
                if m < b.len() && (b[m] == b'.' || b[m] == b'(') {
                    return Some(i);
                }
            }
        }
        if b[i] == b'[' {
            let k = skip_ws(b, i + 1);
            if k < b.len() && matches!(b[k], b'\'' | b'"' | b'`') {
                let q = b[k];
                if b[k + 1..].starts_with(b"constructor") {
                    let after = k + 1 + 11;
                    if after < b.len() && b[after] == q {
                        let m = skip_ws(b, after + 1);
                        if m < b.len() && b[m] == b']' {
                            return Some(i);
                        }
                    }
                }
            }
        }
        if word_before(b, i) && b[i..].starts_with(b"__proto__") && word_after(b, i + 9) {
            return Some(i);
        }
    }
    None
}

fn match_parent_top_access(s: &str) -> Option<usize> {
    const LHS1: [&[u8]; 3] = [b"parent", b"top", b"opener"];
    const RHS1: [&[u8]; 8] = [
        b"postMessage",
        b"document",
        b"location",
        b"frames",
        b"window",
        b"opener",
        b"parent",
        b"top",
    ];
    const LHS2: [&[u8]; 4] = [b"window", b"self", b"globalThis", b"frames"];
    const RHS2: [&[u8]; 4] = [b"parent", b"top", b"opener", b"frameElement"];
    let b = s.as_bytes();
    for i in 0..b.len() {
        if !is_ident_prev(b, i) {
            for lhs in LHS1 {
                if b[i..].starts_with(lhs) && word_after(b, i + lhs.len()) {
                    let k = skip_ws(b, i + lhs.len());
                    if k < b.len() && b[k] == b'.' {
                        let m = skip_ws(b, k + 1);
                        for rhs in RHS1 {
                            if b[m..].starts_with(rhs) && word_after(b, m + rhs.len()) {
                                return Some(i);
                            }
                        }
                    }
                }
            }
        }
        if word_before(b, i) {
            for lhs in LHS2 {
                if b[i..].starts_with(lhs) && word_after(b, i + lhs.len()) {
                    let k = skip_ws(b, i + lhs.len());
                    if k < b.len() && b[k] == b'.' {
                        let m = skip_ws(b, k + 1);
                        for rhs in RHS2 {
                            if b[m..].starts_with(rhs) && word_after(b, m + rhs.len()) {
                                return Some(i);
                            }
                        }
                    }
                }
            }
        }
    }
    None
}

fn match_document_domain(s: &str) -> Option<usize> {
    let b = s.as_bytes();
    for i in 0..b.len() {
        if word_before(b, i) && b[i..].starts_with(b"document") {
            let k = skip_ws(b, i + 8);
            if k < b.len() && b[k] == b'.' {
                let m = skip_ws(b, k + 1);
                if b[m..].starts_with(b"domain") && word_after(b, m + 6) {
                    return Some(i);
                }
            }
        }
    }
    None
}

fn match_indirect_eval(s: &str) -> Option<usize> {
    let b = s.as_bytes();
    for i in 0..b.len() {
        if !is_ident_prev(b, i) {
            let len = if b[i..].starts_with(b"eval") {
                Some(4)
            } else if b[i..].starts_with(b"Function") {
                Some(8)
            } else {
                None
            };
            if let Some(l) = len {
                let k = skip_ws(b, i + l);
                if k < b.len() && matches!(b[k], b',' | b')' | b']' | b';') {
                    return Some(i);
                }
            }
        }
    }
    None
}

fn match_reflect_construct(s: &str) -> Option<usize> {
    let b = s.as_bytes();
    for i in 0..b.len() {
        if word_before(b, i) && b[i..].starts_with(b"Reflect") {
            let k = skip_ws(b, i + 7);
            if k < b.len() && b[k] == b'.' {
                let m = skip_ws(b, k + 1);
                if b[m..].starts_with(b"construct") && word_after(b, m + 9) {
                    return Some(i);
                }
            }
        }
    }
    None
}

fn match_string_timer(s: &str) -> Option<usize> {
    let b = s.as_bytes();
    for i in 0..b.len() {
        if word_before(b, i) {
            let len = if b[i..].starts_with(b"setTimeout") {
                Some(10)
            } else if b[i..].starts_with(b"setInterval") {
                Some(11)
            } else {
                None
            };
            if let Some(l) = len {
                let k = skip_ws(b, i + l);
                if k < b.len() && b[k] == b'(' {
                    let m = skip_ws(b, k + 1);
                    if m < b.len() && matches!(b[m], b'\'' | b'"' | b'`') {
                        return Some(i);
                    }
                }
            }
        }
    }
    None
}

fn match_computed_name(s: &str) -> Option<usize> {
    let b = s.as_bytes();
    for i in 0..b.len() {
        if b[i] == b'[' {
            let k = skip_ws(b, i + 1);
            if k < b.len() && matches!(b[k], b'\'' | b'"' | b'`') {
                let mut m = k + 1;
                while m < b.len() && !matches!(b[m], b'\'' | b'"' | b'`' | b']') {
                    m += 1;
                }
                if m < b.len() && matches!(b[m], b'\'' | b'"' | b'`') {
                    let n = skip_ws(b, m + 1);
                    if n < b.len() && b[n] == b'+' {
                        return Some(i);
                    }
                }
            }
        }
    }
    None
}

fn match_svg_script(s: &str) -> Option<usize> {
    let b = s.as_bytes();
    for i in 0..b.len() {
        if b[i] == b'<'
            && i + 7 <= b.len()
            && b[i + 1..i + 7].eq_ignore_ascii_case(b"script")
            && word_after(b, i + 7)
        {
            return Some(i);
        }
        if b[i].is_ascii_whitespace()
            && i + 3 < b.len()
            && b[i + 1..i + 3].eq_ignore_ascii_case(b"on")
        {
            let mut k = i + 3;
            while k < b.len() && b[k].is_ascii_alphabetic() {
                k += 1;
            }
            if k > i + 3 {
                let m = skip_ws(b, k);
                if m < b.len() && b[m] == b'=' {
                    return Some(i);
                }
            }
        }
    }
    None
}

fn find_large_base64_blob(s: &str) -> Option<usize> {
    let b = s.as_bytes();
    let mut i = 0;
    while i < b.len() {
        if b[i].is_ascii_alphanumeric() || b[i] == b'+' || b[i] == b'/' {
            let start = i;
            while i < b.len() && (b[i].is_ascii_alphanumeric() || b[i] == b'+' || b[i] == b'/') {
                i += 1;
            }
            let body_len = i - start;
            if body_len >= 1000 {
                let mut eq = 0;
                while i < b.len() && b[i] == b'=' && eq < 2 {
                    i += 1;
                    eq += 1;
                }
                if body_len + eq >= BLOB_CHARS {
                    return Some(start);
                }
            }
        } else {
            i += 1;
        }
    }
    None
}

type MatchFn = fn(&str) -> Option<usize>;

const SCAN_RULES: [(MatchFn, &str); 11] = [
    (match_dynamic_import, "dynamic import"),
    (match_import_scripts, "importScripts"),
    (match_eval_call, "eval"),
    (match_function_ctor, "Function constructor"),
    (match_constructor_trick, "constructor trick"),
    (match_parent_top_access, "parent / top access"),
    (match_document_domain, "document.domain"),
    (match_indirect_eval, "indirect eval / Function"),
    (match_reflect_construct, "Reflect.construct"),
    (match_string_timer, "string timer"),
    (match_computed_name, "computed name from strings"),
];

fn is_code_ext(p: &str) -> bool {
    let l = p.to_ascii_lowercase();
    l.ends_with(".js")
        || l.ends_with(".mjs")
        || l.ends_with(".html")
        || l.ends_with(".htm")
        || l.ends_with(".css")
}

fn is_text_ext(p: &str) -> bool {
    if is_code_ext(p) {
        return true;
    }
    let l = p.to_ascii_lowercase();
    l.ends_with(".json")
        || l.ends_with(".md")
        || l.ends_with(".txt")
        || l.ends_with(".svg")
        || l.ends_with(".spd")
        || l.ends_with(".csv")
}

/// Statically scan an extension package's text/code files (`scanPackage` in `scan.ts`).
#[must_use]
pub fn scan_package(manifest: &Value, files: &BTreeMap<String, String>) -> ScanPackageResult {
    let mut run: HashSet<String> = HashSet::new();
    if let Some(wins) = manifest.get("windows").and_then(Value::as_array) {
        for w in wins {
            if let Some(e) = w.get("entry").and_then(Value::as_str) {
                run.insert(e.to_string());
            }
        }
    }
    if let Some(cmds) = manifest.get("commands").and_then(Value::as_array) {
        for c in cmds {
            if c.get("kind").and_then(Value::as_str) == Some("js")
                && let Some(f) = c.get("file").and_then(Value::as_str)
            {
                run.insert(f.to_string());
            }
        }
    }
    if let Some(eng) = manifest.get("engine").and_then(Value::as_array) {
        for r in eng {
            if let Some(f) = r.get("file").and_then(Value::as_str) {
                run.insert(f.to_string());
            }
        }
    }

    let mut findings = Vec::new();
    let mut scanned = 0usize;

    for (p, text) in files {
        if p.to_ascii_lowercase().ends_with(".wasm") {
            continue;
        }
        let code = is_code_ext(p) || run.contains(p);
        if !code && !is_text_ext(p) {
            continue;
        }
        scanned += 1;
        if code {
            for &(matcher, rule) in &SCAN_RULES {
                if let Some(idx) = matcher(text) {
                    findings.push(ScanFinding {
                        file: p.clone(),
                        line: line_at(text, idx),
                        rule: rule.to_string(),
                    });
                }
            }
        }
        if p.to_ascii_lowercase().ends_with(".svg")
            && let Some(idx) = match_svg_script(text)
        {
            findings.push(ScanFinding {
                file: p.clone(),
                line: line_at(text, idx),
                rule: "script in svg".to_string(),
            });
        }
        if let Some(idx) = find_large_base64_blob(text) {
            findings.push(ScanFinding {
                file: p.clone(),
                line: line_at(text, idx),
                rule: "base64 blob over 50 KB".to_string(),
            });
        }
    }

    ScanPackageResult {
        ok: findings.is_empty(),
        findings,
        scanned,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn scans_forbidden_patterns_and_svg_scripts() {
        let mut files = BTreeMap::new();
        files.insert("main.js".into(), "const x = 1;\neval('1+1');\n".into());
        files.insert("icon.svg".into(), "<svg onload=\"alert(1)\"></svg>".into());
        files.insert("readme.md".into(), "Clean docs".into());
        let r = scan_package(&json!({}), &files);
        assert!(!r.ok);
        assert_eq!(r.scanned, 3);
        assert!(r.findings.iter().any(|f| f.rule == "eval" && f.line == 2));
        assert!(r.findings.iter().any(|f| f.rule == "script in svg"));
    }

    #[test]
    fn short_and_utf8_inputs_never_panic() {
        for len in 0..=20 {
            let s = "a".repeat(len);
            let mut files = BTreeMap::new();
            files.insert("short.js".into(), s);
            files.insert("short.svg".into(), "x".repeat(len));
            let r = scan_package(&json!({}), &files);
            assert!(r.ok, "unexpected finding for len {len}");
            assert_eq!(r.scanned, 2);
        }
        let samples = [
            "",
            "x",
            "importScript",
            "importScripts",
            "importScripts()",
            "é",
            "🚀",
            "日本語",
            "/* é */",
            "eval(",
            "new Function",
        ];
        for sample in samples {
            let mut files = BTreeMap::new();
            files.insert("m.js".into(), sample.to_string());
            let r = scan_package(&json!({}), &files);
            assert_eq!(r.scanned, 1);
            if sample == "importScripts" || sample == "importScripts()" {
                assert!(
                    r.findings.iter().any(|f| f.rule == "importScripts"),
                    "expected importScripts finding for {sample:?}"
                );
            }
        }
    }
}
