//! Knowledge-pack sanitizer and secret/PII deny-list scanner
//! (port of `app/src/agent/knowledge/sanitize.ts`).
//!
//! Pure Rust scanner with zero external regex dependencies and zero panics.

use serde::{Deserialize, Serialize};

/// One deny-list match in a text.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SanitizeViolation {
    pub rule: String,
    #[serde(rename = "match")]
    pub matched: String,
}

fn is_word_byte(b: u8) -> bool {
    b.is_ascii_alphanumeric() || b == b'_'
}

fn word_boundary_before(bytes: &[u8], i: usize) -> bool {
    i == 0 || !is_word_byte(bytes[i - 1])
}

fn word_boundary_after(bytes: &[u8], end: usize) -> bool {
    end >= bytes.len() || !is_word_byte(bytes[end])
}

fn find_email_spans(s: &str) -> Vec<(usize, usize)> {
    let b = s.as_bytes();
    let mut out = Vec::new();
    let mut i = 0;
    while i < b.len() {
        if matches!(b[i], b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'.' | b'_' | b'%' | b'+' | b'-')
        {
            let start = i;
            let mut j = i;
            while j < b.len()
                && matches!(
                    b[j],
                    b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'.' | b'_' | b'%' | b'+' | b'-'
                )
            {
                j += 1;
            }
            if j > start && j < b.len() && b[j] == b'@' {
                let mut k = j + 1;
                let mut last_dot: Option<usize> = None;
                let mut seg_len = 0usize;
                let mut valid = true;
                let mut end_good = None;
                while k < b.len() {
                    let c = b[k];
                    if c.is_ascii_alphanumeric() || c == b'-' {
                        seg_len += 1;
                        k += 1;
                    } else if c == b'.' && seg_len > 0 {
                        if let Some(d) = last_dot {
                            let tld = &b[d + 1..k];
                            if tld.len() >= 2 && tld.iter().all(u8::is_ascii_alphabetic) {
                                end_good = Some(k);
                            }
                        }
                        last_dot = Some(k);
                        seg_len = 0;
                        k += 1;
                    } else {
                        break;
                    }
                }
                if let Some(d) = last_dot {
                    let tld_end = if seg_len > 0 { k } else { d };
                    let tld = &b[d + 1..tld_end];
                    if tld.len() >= 2 && tld.iter().all(u8::is_ascii_alphabetic) {
                        end_good = Some(tld_end);
                    } else if !tld.is_empty() {
                        // Trim non-alpha tail on last segment to match regex [A-Za-z]{2,}
                        let alpha_len = tld.iter().take_while(|c| c.is_ascii_alphabetic()).count();
                        if alpha_len >= 2 {
                            end_good = Some(d + 1 + alpha_len);
                        }
                    }
                } else {
                    valid = false;
                }
                if valid && let Some(end) = end_good {
                    out.push((start, end));
                    i = end;
                    continue;
                }
            }
            i = j.max(start + 1);
        } else {
            i += 1;
        }
    }
    out
}

fn find_token_prefix_spans(s: &str) -> Vec<(usize, usize)> {
    let b = s.as_bytes();
    let mut out = Vec::new();
    let mut i = 0;
    while i < b.len() {
        if word_boundary_before(b, i) {
            let rest = &b[i..];
            // sk-/pk-/rk- + 16+ [A-Za-z0-9_-]
            if (rest.starts_with(b"sk-") || rest.starts_with(b"pk-") || rest.starts_with(b"rk-"))
                && i + 3 <= b.len()
            {
                let mut k = i + 3;
                while k < b.len()
                    && (b[k].is_ascii_alphanumeric() || b[k] == b'_' || b[k] == b'-')
                {
                    k += 1;
                }
                if k - (i + 3) >= 16 {
                    out.push((i, k));
                    i = k;
                    continue;
                }
            }
            // gh[pousr]_ + 16+ [A-Za-z0-9]
            if rest.starts_with(b"gh")
                && i + 4 <= b.len()
                && matches!(b[i + 2], b'p' | b'o' | b'u' | b's' | b'r')
                && b[i + 3] == b'_'
            {
                let mut k = i + 4;
                while k < b.len() && b[k].is_ascii_alphanumeric() {
                    k += 1;
                }
                if k - (i + 4) >= 16 {
                    out.push((i, k));
                    i = k;
                    continue;
                }
            }
            // xox[abprs]- + 10+ [A-Za-z0-9-]
            if rest.starts_with(b"xox")
                && i + 5 <= b.len()
                && matches!(b[i + 3], b'a' | b'b' | b'p' | b'r' | b's')
                && b[i + 4] == b'-'
            {
                let mut k = i + 5;
                while k < b.len() && (b[k].is_ascii_alphanumeric() || b[k] == b'-') {
                    k += 1;
                }
                if k - (i + 5) >= 10 {
                    out.push((i, k));
                    i = k;
                    continue;
                }
            }
            // AIza + 20+ [0-9A-Za-z_-]
            if rest.starts_with(b"AIza") {
                let mut k = i + 4;
                while k < b.len()
                    && (b[k].is_ascii_alphanumeric() || b[k] == b'_' || b[k] == b'-')
                {
                    k += 1;
                }
                if k - (i + 4) >= 20 {
                    out.push((i, k));
                    i = k;
                    continue;
                }
            }
            // AKIA + 12+ [0-9A-Z]
            if rest.starts_with(b"AKIA") {
                let mut k = i + 4;
                while k < b.len() && (b[k].is_ascii_uppercase() || b[k].is_ascii_digit()) {
                    k += 1;
                }
                if k - (i + 4) >= 12 {
                    out.push((i, k));
                    i = k;
                    continue;
                }
            }
            // eyJ + 15+ [A-Za-z0-9_-] + '.' + 10+ [A-Za-z0-9_-]
            if rest.starts_with(b"eyJ") {
                let mut k = i + 3;
                while k < b.len()
                    && (b[k].is_ascii_alphanumeric() || b[k] == b'_' || b[k] == b'-')
                {
                    k += 1;
                }
                if k - (i + 3) >= 15 && k < b.len() && b[k] == b'.' {
                    let dot = k;
                    k += 1;
                    while k < b.len()
                        && (b[k].is_ascii_alphanumeric() || b[k] == b'_' || b[k] == b'-')
                    {
                        k += 1;
                    }
                    if k - (dot + 1) >= 10 {
                        out.push((i, k));
                        i = k;
                        continue;
                    }
                }
            }
        }
        i += 1;
    }
    out
}

fn find_bearer_spans(s: &str) -> Vec<(usize, usize)> {
    let b = s.as_bytes();
    let mut out = Vec::new();
    let mut i = 0;
    while i + 7 <= b.len() {
        if word_boundary_before(b, i) && b[i..i + 6].eq_ignore_ascii_case(b"bearer") {
            let mut k = i + 6;
            let ws_start = k;
            while k < b.len() && b[k].is_ascii_whitespace() {
                k += 1;
            }
            if k > ws_start {
                let tok_start = k;
                while k < b.len()
                    && (b[k].is_ascii_alphanumeric()
                        || matches!(b[k], b'.' | b'_' | b'~' | b'+' | b'/' | b'=' | b'-'))
                {
                    k += 1;
                }
                if k - tok_start >= 16 {
                    out.push((i, k));
                    i = k;
                    continue;
                }
            }
        }
        i += 1;
    }
    out
}

fn find_long_secret_spans(s: &str) -> Vec<(usize, usize)> {
    let b = s.as_bytes();
    let mut out = Vec::new();
    let mut i = 0;
    while i < b.len() {
        if word_boundary_before(b, i)
            && (b[i].is_ascii_alphanumeric() || matches!(b[i], b'+' | b'/' | b'_' | b'-'))
        {
            let mut k = i;
            let mut has_digit = false;
            let mut has_alpha = false;
            while k < b.len()
                && (b[k].is_ascii_alphanumeric() || matches!(b[k], b'+' | b'/' | b'_' | b'-'))
            {
                if b[k].is_ascii_digit() {
                    has_digit = true;
                }
                if b[k].is_ascii_alphabetic() {
                    has_alpha = true;
                }
                k += 1;
            }
            // Trim trailing non-word chars if needed so word_boundary_after holds
            let mut end = k;
            while end > i && !is_word_byte(b[end - 1]) {
                end -= 1;
            }
            if end >= i + 40 && word_boundary_after(b, end) && has_digit && has_alpha {
                // Re-verify digit and alpha inside [i..end]
                let slice = &b[i..end];
                if slice.iter().any(u8::is_ascii_digit)
                    && slice.iter().any(u8::is_ascii_alphabetic)
                {
                    out.push((i, end));
                    i = end;
                    continue;
                }
            }
            i = k.max(i + 1);
        } else {
            i += 1;
        }
    }
    out
}

fn find_hex_secret_spans(s: &str) -> Vec<(usize, usize)> {
    let b = s.as_bytes();
    let mut out = Vec::new();
    let mut i = 0;
    while i < b.len() {
        if word_boundary_before(b, i) && b[i].is_ascii_hexdigit() {
            let mut k = i;
            while k < b.len() && b[k].is_ascii_hexdigit() {
                k += 1;
            }
            if k - i >= 32 && word_boundary_after(b, k) {
                out.push((i, k));
                i = k;
                continue;
            }
            i = k.max(i + 1);
        } else {
            i += 1;
        }
    }
    out
}

fn find_secret_assign_spans(s: &str) -> Vec<(usize, usize)> {
    const KEYS: [&[u8]; 7] = [
        b"password",
        b"passwd",
        b"secret",
        b"api_key",
        b"api-key",
        b"apikey",
        b"token",
    ];
    let b = s.as_bytes();
    let mut out = Vec::new();
    let mut i = 0;
    while i < b.len() {
        if word_boundary_before(b, i)
            && let Some(key) = KEYS
                .iter()
                .find(|k| i + k.len() <= b.len() && b[i..i + k.len()].eq_ignore_ascii_case(k))
        {
            let mut k = i + key.len();
            while k < b.len() && b[k].is_ascii_whitespace() {
                k += 1;
            }
            if k < b.len() && (b[k] == b':' || b[k] == b'=') {
                k += 1;
                while k < b.len() && b[k].is_ascii_whitespace() {
                    k += 1;
                }
                let val_start = k;
                while k < b.len() && !b[k].is_ascii_whitespace() {
                    k += 1;
                }
                if k - val_start >= 6 {
                    out.push((i, k));
                    i = k;
                    continue;
                }
            }
        }
        i += 1;
    }
    out
}

fn find_drive_path_spans(s: &str) -> Vec<(usize, usize)> {
    const ROOTS: [&[u8]; 7] = [
        b"Users",
        b"Documents and Settings",
        b"devSchedule",
        b"devReference",
        b"dev",
        b"Program Files",
        b"Program Files (x86)",
    ];
    let b = s.as_bytes();
    let mut out = Vec::new();
    let mut i = 0;
    while i + 3 < b.len() {
        if word_boundary_before(b, i)
            && b[i].is_ascii_alphabetic()
            && b[i + 1] == b':'
            && (b[i + 2] == b'\\' || b[i + 2] == b'/')
        {
            let after_sep = i + 3;
            if ROOTS.iter().any(|r| {
                after_sep + r.len() <= b.len()
                    && b[after_sep..after_sep + r.len()].eq_ignore_ascii_case(r)
            }) {
                let mut k = after_sep;
                while k < b.len()
                    && !b[k].is_ascii_whitespace()
                    && !matches!(b[k], b')' | b']' | b'"' | b'\'')
                {
                    k += 1;
                }
                out.push((i, k));
                i = k;
                continue;
            }
        }
        i += 1;
    }
    out
}

fn find_user_path_spans(s: &str) -> Vec<(usize, usize)> {
    let b = s.as_bytes();
    let mut out = Vec::new();
    let mut i = 0;
    while i < b.len() {
        let prefix_len = if b[i..].starts_with(b"/Users/") {
            Some(7)
        } else if b[i..].starts_with(b"/home/") {
            Some(6)
        } else {
            None
        };
        if let Some(plen) = prefix_len {
            let mut k = i + plen;
            while k < b.len()
                && (b[k].is_ascii_alphanumeric() || matches!(b[k], b'.' | b'_' | b' ' | b'-'))
            {
                k += 1;
            }
            if k > i + plen {
                out.push((i, k));
                i = k;
                continue;
            }
        }
        i += 1;
    }
    out
}

fn find_unc_path_spans(s: &str) -> Vec<(usize, usize)> {
    let b = s.as_bytes();
    let mut out = Vec::new();
    let mut i = 0;
    while i + 3 < b.len() {
        if b[i] == b'\\' && b[i + 1] == b'\\' {
            let mut k = i + 2;
            while k < b.len()
                && (b[k].is_ascii_alphanumeric() || matches!(b[k], b'.' | b'_' | b'-'))
            {
                k += 1;
            }
            if k > i + 2 && k < b.len() && b[k] == b'\\' {
                k += 1;
                let share_start = k;
                while k < b.len() && !b[k].is_ascii_whitespace() {
                    k += 1;
                }
                if k > share_start {
                    out.push((i, k));
                    i = k;
                    continue;
                }
            }
        }
        i += 1;
    }
    out
}

fn find_username_spans(s: &str) -> Vec<(usize, usize)> {
    let b = s.as_bytes();
    let mut out = Vec::new();
    let mut i = 0;
    while i < b.len() {
        if i + 6 <= b.len()
            && (b[i..i + 6].eq_ignore_ascii_case(b"enrico")
                || b[i..i + 6].eq_ignore_ascii_case(b"marlon"))
        {
            out.push((i, i + 6));
            i += 6;
            continue;
        }
        i += 1;
    }
    out
}

type SpanFn = fn(&str) -> Vec<(usize, usize)>;

const RULES: [(&str, SpanFn); 10] = [
    ("email", find_email_spans),
    ("token-prefix", find_token_prefix_spans),
    ("bearer", find_bearer_spans),
    ("long-secret", find_long_secret_spans),
    ("hex-secret", find_hex_secret_spans),
    ("secret-assign", find_secret_assign_spans),
    ("drive-path", find_drive_path_spans),
    ("user-path", find_user_path_spans),
    ("unc-path", find_unc_path_spans),
    ("username", find_username_spans),
];

fn replace_spans(s: &str, spans: &[(usize, usize)], replacement: &str) -> String {
    if spans.is_empty() {
        return s.to_string();
    }
    let mut out = String::with_capacity(s.len());
    let mut last = 0;
    for &(start, end) in spans {
        if start >= last && end <= s.len() {
            out.push_str(&s[last..start]);
            out.push_str(replacement);
            last = end;
        }
    }
    out.push_str(&s[last..]);
    out
}

/// Return every deny-list hit in `text`, matching `findViolations` in `sanitize.ts`.
#[must_use]
pub fn find_violations(text: &str) -> Vec<SanitizeViolation> {
    let mut out = Vec::new();
    for (rule, finder) in RULES {
        for (start, end) in finder(text) {
            let matched: String = text[start..end].chars().take(60).collect();
            out.push(SanitizeViolation {
                rule: rule.to_string(),
                matched,
            });
        }
    }
    out
}

/// Replace every deny-list hit with `"[removed]"`, matching `sanitize` in `sanitize.ts`.
#[must_use]
pub fn sanitize(text: &str) -> String {
    let mut cur = text.to_string();
    for (_, finder) in RULES {
        let spans = finder(&cur);
        if !spans.is_empty() {
            cur = replace_spans(&cur, &spans, "[removed]");
        }
    }
    cur
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_and_sanitizes_all_rules() {
        let sample = "Contact alice@example.com with sk-1234567890abcdef1234 or Bearer abcdefghijklmnop1234, path /Users/alice and C:\\Users\\bob\\doc.txt and \\\\srv\\share\\f";
        let v = find_violations(sample);
        assert!(v.iter().any(|x| x.rule == "email"));
        assert!(v.iter().any(|x| x.rule == "token-prefix"));
        assert!(v.iter().any(|x| x.rule == "bearer"));
        assert!(v.iter().any(|x| x.rule == "user-path"));
        assert!(v.iter().any(|x| x.rule == "drive-path"));
        assert!(v.iter().any(|x| x.rule == "unc-path"));
        let clean = sanitize(sample);
        assert!(find_violations(&clean).is_empty());
    }
}
