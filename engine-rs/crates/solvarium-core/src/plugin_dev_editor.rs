//! Dev Tools editor modes: syntax highlighting, bracket/scan linting, and `sol.`/`tx.` completion
//! (port of `app/src/plugins/devEditor.ts`).
//!
//! Pure, zero-panic, zero external deps.

use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct HighlightSpan {
    pub c: String,
    pub x: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct EditorLintDiagnostic {
    pub line: usize,
    pub severity: String,
    pub message: String,
}

const JS_KW: &[&str] = &[
    "const",
    "let",
    "var",
    "function",
    "async",
    "await",
    "return",
    "if",
    "else",
    "for",
    "of",
    "in",
    "while",
    "do",
    "break",
    "continue",
    "new",
    "try",
    "catch",
    "finally",
    "throw",
    "class",
    "extends",
    "import",
    "export",
    "default",
    "typeof",
    "instanceof",
    "null",
    "undefined",
    "true",
    "false",
    "this",
    "switch",
    "case",
];

#[must_use]
pub fn mode_of(path: &str) -> &'static str {
    let Some(dot) = path.rfind('.') else {
        return "text";
    };
    let ext = &path[dot + 1..];
    if !ext.bytes().all(|b| b.is_ascii_alphabetic()) || ext.is_empty() {
        return "text";
    }
    match ext.to_ascii_lowercase().as_str() {
        "htm" | "html" => "html",
        "js" | "mjs" => "js",
        "css" => "css",
        "spd" => "spd",
        "json" => "json",
        _ => "text",
    }
}

fn push_span(out: &mut Vec<HighlightSpan>, c: &str, x: &str) {
    if x.is_empty() {
        return;
    }
    if let Some(last) = out.last_mut()
        && last.c == c
    {
        last.x.push_str(x);
        return;
    }
    out.push(HighlightSpan {
        c: c.to_string(),
        x: x.to_string(),
    });
}

fn js_line(line: &str) -> Vec<HighlightSpan> {
    let mut out = Vec::new();
    let bytes = line.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        let ch = bytes[i];
        if ch == b'/' && i + 1 < bytes.len() && bytes[i + 1] == b'/' {
            push_span(&mut out, "c", &line[i..]);
            break;
        }
        if ch == b'/' && i + 1 < bytes.len() && bytes[i + 1] == b'*' {
            let j = line[i + 2..]
                .find("*/")
                .map(|off| i + 2 + off + 2)
                .unwrap_or(line.len());
            push_span(&mut out, "c", &line[i..j]);
            i = j;
            continue;
        }
        if matches!(ch, b'"' | b'\'' | b'`') {
            let mut j = i + 1;
            while j < bytes.len() && bytes[j] != ch {
                if bytes[j] == b'\\' {
                    j = (j + 2).min(bytes.len());
                } else {
                    j += 1;
                }
            }
            let end = (j + 1).min(line.len());
            push_span(&mut out, "s", &line[i..end]);
            i = end;
            continue;
        }
        if ch.is_ascii_alphabetic() || ch == b'_' || ch == b'$' {
            let mut j = i + 1;
            while j < bytes.len()
                && (bytes[j].is_ascii_alphanumeric() || bytes[j] == b'_' || bytes[j] == b'$')
            {
                j += 1;
            }
            let w = &line[i..j];
            let cls = if JS_KW.contains(&w) {
                "k"
            } else if w == "sol" {
                "m"
            } else {
                ""
            };
            push_span(&mut out, cls, w);
            i = j;
            continue;
        }
        // Safe UTF-8 character step
        let ch_len = line[i..].chars().next().map_or(1, char::len_utf8);
        push_span(&mut out, "", &line[i..i + ch_len]);
        i += ch_len;
    }
    out
}

fn css_line(line: &str) -> Vec<HighlightSpan> {
    if line.trim_start().starts_with("/*") {
        return vec![HighlightSpan {
            c: "c".into(),
            x: line.to_string(),
        }];
    }
    if let Some(brace) = line.find('{') {
        let prefix = &line[..brace];
        if !prefix.contains(':') && !prefix.contains(';') {
            let mut out = Vec::new();
            push_span(&mut out, "k", prefix);
            push_span(&mut out, "", &line[brace..]);
            return out;
        }
    }
    let bytes = line.as_bytes();
    let mut i = 0;
    while i < bytes.len() && bytes[i].is_ascii_whitespace() {
        i += 1;
    }
    let prop_start = i;
    while i < bytes.len()
        && (bytes[i].is_ascii_alphanumeric() || bytes[i] == b'_' || bytes[i] == b'-')
    {
        i += 1;
    }
    let prop_end = i;
    if prop_end > prop_start {
        let mut j = prop_end;
        while j < bytes.len() && bytes[j].is_ascii_whitespace() {
            j += 1;
        }
        if j < bytes.len() && bytes[j] == b':' {
            let mut out = Vec::new();
            push_span(&mut out, "", &line[..prop_start]);
            push_span(&mut out, "m", &line[prop_start..prop_end]);
            push_span(&mut out, "", &line[prop_end..=j]);
            push_span(&mut out, "s", &line[j + 1..]);
            return out;
        }
    }
    vec![HighlightSpan {
        c: String::new(),
        x: line.to_string(),
    }]
}

fn html_line(line: &str) -> Vec<HighlightSpan> {
    let mut out = Vec::new();
    let bytes = line.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if line[i..].starts_with("<!--") {
            let j = line[i + 4..]
                .find("-->")
                .map(|off| i + 4 + off + 3)
                .unwrap_or(line.len());
            push_span(&mut out, "c", &line[i..j]);
            i = j;
            continue;
        }
        if bytes[i] == b'<' {
            let j = line[i..]
                .find('>')
                .map(|off| i + off + 1)
                .unwrap_or(line.len());
            let tag = &line[i..j];
            let tb = tag.as_bytes();
            let mut k = 0;
            while k < tb.len() {
                if tb[k] == b'"' || tb[k] == b'\'' {
                    let q = tb[k];
                    let mut m = k + 1;
                    while m < tb.len() && tb[m] != q {
                        m += 1;
                    }
                    let end = (m + 1).min(tb.len());
                    push_span(&mut out, "s", &tag[k..end]);
                    k = end;
                } else {
                    let start = k;
                    while k < tb.len() && tb[k] != b'"' && tb[k] != b'\'' {
                        k += 1;
                    }
                    push_span(&mut out, "k", &tag[start..k]);
                }
            }
            i = j;
            continue;
        }
        let j = line[i..].find('<').map(|off| i + off).unwrap_or(line.len());
        push_span(&mut out, "", &line[i..j]);
        i = j;
    }
    out
}

#[must_use]
pub fn highlight(text: &str, mode: &str) -> Vec<Vec<HighlightSpan>> {
    let mut in_script = false;
    text.split('\n')
        .map(|line| match mode {
            "js" => js_line(line),
            "css" => css_line(line),
            "html" => {
                let lower = line.to_ascii_lowercase();
                if lower.contains("</script>") {
                    in_script = false;
                    html_line(line)
                } else if in_script {
                    js_line(line)
                } else {
                    if let Some(pos) = lower.find("<script") {
                        let rest = &lower[pos + 7..];
                        if let Some(gt) = rest.find('>')
                            && rest[gt + 1..].trim().is_empty()
                        {
                            in_script = true;
                        }
                    }
                    html_line(line)
                }
            }
            _ => vec![HighlightSpan {
                c: String::new(),
                x: line.to_string(),
            }],
        })
        .collect()
}

fn strip_comments_and_strings(line: &str) -> String {
    let mut out = String::with_capacity(line.len());
    let b = line.as_bytes();
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'/' && i + 1 < b.len() && b[i + 1] == b'/' {
            break;
        }
        if b[i] == b'/' && i + 1 < b.len() && b[i + 1] == b'*' {
            i = line[i + 2..]
                .find("*/")
                .map(|off| i + 2 + off + 2)
                .unwrap_or(b.len());
            continue;
        }
        if matches!(b[i], b'"' | b'\'' | b'`') {
            let q = b[i];
            i += 1;
            while i < b.len() && b[i] != q {
                if b[i] == b'\\' {
                    i = (i + 2).min(b.len());
                } else {
                    i += 1;
                }
            }
            if i < b.len() {
                i += 1;
            }
            continue;
        }
        let ch_len = line[i..].chars().next().map_or(1, char::len_utf8);
        out.push_str(&line[i..i + ch_len]);
        i += ch_len;
    }
    out
}

#[must_use]
pub fn lint(text: &str, mode: &str, path: &str) -> Vec<EditorLintDiagnostic> {
    let mut out = Vec::new();
    let lines: Vec<&str> = text.split('\n').collect();
    if mode == "js" || mode == "css" {
        let mut stack: Vec<(char, usize)> = Vec::new();
        for (i, l) in lines.iter().enumerate() {
            let code = strip_comments_and_strings(l);
            for ch in code.chars() {
                if matches!(ch, '(' | '[' | '{') {
                    stack.push((ch, i + 1));
                } else if matches!(ch, ')' | ']' | '}') {
                    let expected = stack.pop().map(|(open, _)| match open {
                        '(' => ')',
                        '[' => ']',
                        _ => '}',
                    });
                    if expected != Some(ch) {
                        out.push(EditorLintDiagnostic {
                            line: i + 1,
                            severity: "error".into(),
                            message: format!("unexpected {ch}"),
                        });
                    }
                }
            }
        }
        for (ch, ln) in stack {
            out.push(EditorLintDiagnostic {
                line: ln,
                severity: "error".into(),
                message: format!("{ch} is never closed"),
            });
        }
    }
    if mode == "js" || mode == "html" {
        // Reuse solvarium-core::plugin_scan on a synthetic 1-file package for static rules
        let mut files = std::collections::BTreeMap::new();
        let fname = if path.is_empty() { "file.js" } else { path };
        let scan_name =
            if fname.ends_with(".js") || fname.ends_with(".html") || fname.ends_with(".htm") {
                fname.to_string()
            } else if mode == "html" {
                format!("{fname}.html")
            } else {
                format!("{fname}.js")
            };
        files.insert(scan_name, text.to_string());
        let res = crate::plugin_scan::scan_package(&Value::Null, &files);
        for f in res.findings {
            out.push(EditorLintDiagnostic {
                line: f.line,
                severity: "error".into(),
                message: format!("{}: Create version refuses it ({path})", f.rule),
            });
        }
    }
    if mode == "json"
        && let Err(e) = serde_json::from_str::<Value>(text)
    {
        out.push(EditorLintDiagnostic {
            line: 1,
            severity: "error".into(),
            message: format!("not valid JSON: {e}"),
        });
    }
    out.sort_by_key(|d| d.line);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mode_highlight_and_lint() {
        assert_eq!(mode_of("mod.js"), "js");
        assert_eq!(mode_of("index.HTML"), "html");
        assert_eq!(mode_of("style.css"), "css");
        assert_eq!(mode_of("data.json"), "json");
        assert_eq!(mode_of("README.md"), "text");

        let hl = highlight("const x = sol.cpm.current(); // ok", "js");
        assert_eq!(hl.len(), 1);
        assert!(hl[0].iter().any(|s| s.c == "k" && s.x == "const"));
        assert!(hl[0].iter().any(|s| s.c == "m" && s.x == "sol"));
        assert!(hl[0].iter().any(|s| s.c == "c" && s.x == "// ok"));

        let diags = lint("function f() {\n  eval('1');\n", "js", "mod.js");
        assert!(diags.iter().any(|d| d.message.contains("never closed")));
        assert!(
            diags
                .iter()
                .any(|d| d.message.contains("Create version refuses it"))
        );
    }

    #[test]
    fn multibyte_utf8_never_panics() {
        let hl = highlight("const s = '日本語 🚀'; /* 注释 */", "js");
        assert_eq!(hl.len(), 1);
        let d = lint("{bad", "json", "a.json");
        assert_eq!(d.len(), 1);
    }
}
