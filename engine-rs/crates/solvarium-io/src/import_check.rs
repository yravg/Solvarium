//! Import prechecks, XML structural validation, and format sniffing matching
//! `app/src/io/importCheck.js` and `app/src/io/readSchedule.js`.

use serde::{Deserialize, Serialize};

const OPENS: &[&str] = &[
    "slv", "yrm", "sprj", "xer", "xml", "p6xml", "xlsx", "xlsm", "csv", "json", "sm", "txt", "mpp",
    "ifc",
];

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FormatDetection {
    pub kind: String,
    pub ext: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportCheckDiagnostic {
    pub ok: bool,
    pub code: Option<String>,
    pub message: Option<String>,
    pub detail: Option<String>,
}

fn ext_of(name: &str) -> String {
    match name.rsplit_once('.') {
        Some((_, ext)) if !ext.is_empty() => ext.to_ascii_lowercase(),
        _ => String::new(),
    }
}

fn strip_bom_and_ws(bytes: &[u8]) -> &[u8] {
    let b = bytes.strip_prefix(&[0xEF, 0xBB, 0xBF]).unwrap_or(bytes);
    let mut i = 0;
    while i < b.len() && b[i].is_ascii_whitespace() {
        i += 1;
    }
    &b[i..]
}

pub fn is_slv_bytes(bytes: &[u8], name: &str) -> bool {
    if ext_of(name) == "slv" {
        return true;
    }
    if bytes.starts_with(b"SLV1") {
        return true;
    }
    bytes.len() >= 4
        && &bytes[0..4] == b"PK\x03\x04"
        && bytes.windows(13).any(|w| w == b"manifest.json")
        && (bytes.windows(10).any(|w| w == b"ir/project")
            || bytes.windows(15).any(|w| w == b"domains/project"))
}

pub fn is_sprj_bytes(bytes: &[u8]) -> bool {
    (bytes.len() >= 4 && &bytes[0..4] == b"\x16\x9a\x53\x2e")
        || (bytes.len() >= 12
            && (bytes.starts_with(b"SPIDER")
                || bytes.starts_with(b"\x1f\x8b")
                || bytes.windows(14).take(64).any(|w| w == b"Spider Project")))
}

pub fn is_ole_compound(bytes: &[u8]) -> bool {
    bytes.len() >= 8 && bytes[0..8] == [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1]
}

pub fn is_mspxml_head(head: &str) -> bool {
    if let Some(pos) = head.find("<Project") {
        let rest = &head[pos + 8..];
        let after_char = rest.as_bytes().first().copied().unwrap_or(b' ');
        if after_char.is_ascii_alphanumeric() || after_char == b'_' {
            return false;
        }
        if let Some(gt) = rest.find('>') {
            return rest[..gt].contains("schemas.microsoft.com/project");
        }
    }
    false
}

pub fn is_yrm_bytes(bytes: &[u8], name: &str) -> bool {
    if ext_of(name) == "yrm" {
        return true;
    }
    if bytes.is_empty() {
        return false;
    }
    let limit = bytes.len().min(4 * 1024 * 1024);
    let trimmed = strip_bom_and_ws(&bytes[..limit]);
    if !trimmed.starts_with(b"{") {
        return false;
    }
    let text = String::from_utf8_lossy(trimmed);
    has_json_array_key(&text, "\"lanes\"")
        && has_json_array_key(&text, "\"items\"")
        && !has_json_array_key(&text, "\"activities\"")
}

fn has_json_array_key(text: &str, key: &str) -> bool {
    let mut start = 0;
    while let Some(pos) = text[start..].find(key) {
        let after = &text[start + pos + key.len()..];
        let mut chars = after.bytes().skip_while(u8::is_ascii_whitespace);
        if chars.next() == Some(b':') {
            let next = chars.find(|b| !b.is_ascii_whitespace());
            if next == Some(b'[') {
                return true;
            }
        }
        start += pos + key.len();
    }
    false
}

/// Detect schedule file format from name and first bytes (matches `readSchedule.js:detectFormat`).
pub fn detect_format(bytes: &[u8], name: &str) -> FormatDetection {
    let ext = ext_of(name);
    let head_slice = &bytes[..bytes.len().min(4096)];
    let head_bytes = strip_bom_and_ws(head_slice);
    let head = String::from_utf8_lossy(head_bytes);

    let kind = if is_slv_bytes(bytes, name) || ext == "slv" {
        "SLV"
    } else if is_sprj_bytes(bytes) {
        "SPJ"
    } else if (bytes.len() >= 2 && bytes[0] == 0x50 && bytes[1] == 0x4B)
        || ext == "xlsx"
        || ext == "xlsm"
    {
        "XLSX"
    } else if ext == "csv" {
        "CSV"
    } else if ext == "ifc" || head.starts_with("ISO-10303-21") {
        "IFC"
    } else if head.starts_with("ERMHDR") || ext == "xer" {
        "XER"
    } else if head.starts_with('<') || ext == "xml" || ext == "p6xml" {
        if is_mspxml_head(&head) {
            "MSPXML"
        } else {
            "P6XML"
        }
    } else if ext == "mpp" || is_ole_compound(bytes) {
        "MPP"
    } else if ext == "yrm"
        || ((head.starts_with('{') || ext == "json") && is_yrm_bytes(bytes, name))
    {
        "YRM"
    } else if head.starts_with('{') || head.starts_with('[') || ext == "json" {
        "SPJ"
    } else {
        "SM"
    };

    FormatDetection {
        kind: kind.to_string(),
        ext,
    }
}

/// Precheck bytes and filename (matches `importCheck.js:precheck`).
pub fn precheck(bytes: &[u8], name: &str) -> ImportCheckDiagnostic {
    let ext = ext_of(name);
    let head_slice = &bytes[..bytes.len().min(4096)];
    let head_trimmed = strip_bom_and_ws(head_slice);

    if bytes.is_empty() || (bytes.len() <= 4096 && head_trimmed.is_empty()) {
        return ImportCheckDiagnostic {
            ok: false,
            code: Some("EMPTY_FILE".to_string()),
            message: Some("File is empty".to_string()),
            detail: None,
        };
    }

    let known = head_trimmed.starts_with(b"ERMHDR")
        || head_trimmed.starts_with(b"ISO-10303-21")
        || head_trimmed.starts_with(b"<")
        || head_trimmed.starts_with(b"{")
        || head_trimmed.starts_with(b"[")
        || (bytes.len() >= 2 && bytes[0] == 0x50 && bytes[1] == 0x4B);

    if !ext.is_empty() && !OPENS.contains(&ext.as_str()) && !known {
        return ImportCheckDiagnostic {
            ok: false,
            code: Some("UNSUPPORTED_FORMAT".to_string()),
            message: Some(format!("Unsupported file type (.{ext})")),
            detail: Some(format!(".{ext}")),
        };
    }

    ImportCheckDiagnostic {
        ok: true,
        code: None,
        message: None,
        detail: None,
    }
}

/// Check if XML has a root element and closes it (matches `importCheck.js:xmlProblem`).
pub fn xml_problem(text: &str) -> ImportCheckDiagnostic {
    let s = text.strip_prefix('\u{FEFF}').unwrap_or(text);
    // Skip leading whitespace, <?...?> processing instructions, and <!--...--> comments
    let b = s.as_bytes();
    let mut i = 0;
    loop {
        while i < b.len() && b[i].is_ascii_whitespace() {
            i += 1;
        }
        if b.get(i..i + 2) == Some(b"<?") {
            if let Some(end) = s[i + 2..].find("?>") {
                i += 2 + end + 2;
                continue;
            }
            break;
        }
        if b.get(i..i + 4) == Some(b"<!--") {
            if let Some(end) = s[i + 4..].find("-->") {
                i += 4 + end + 3;
                continue;
            }
            break;
        }
        break;
    }

    if b.get(i) != Some(&b'<') {
        return ImportCheckDiagnostic {
            ok: false,
            code: Some("XML_NO_ROOT".to_string()),
            message: Some("XML has no root element".to_string()),
            detail: None,
        };
    }
    let name_start = i + 1;
    let first = b.get(name_start).copied().unwrap_or(0);
    if !(first.is_ascii_alphabetic() || first == b'_') {
        return ImportCheckDiagnostic {
            ok: false,
            code: Some("XML_NO_ROOT".to_string()),
            message: Some("XML has no root element".to_string()),
            detail: None,
        };
    }
    let mut name_end = name_start + 1;
    while name_end < b.len() {
        let c = b[name_end];
        if c.is_ascii_alphanumeric() || c == b'_' || c == b'.' || c == b':' || c == b'-' {
            name_end += 1;
        } else {
            break;
        }
    }
    let root = &s[name_start..name_end];

    // Check end of document (skip trailing whitespace and trailing comments)
    let mut end_str = s.trim_end();
    while let Some(stripped) = strip_trailing_comment(end_str) {
        end_str = stripped.trim_end();
    }

    if end_str.ends_with("/>") {
        return ImportCheckDiagnostic {
            ok: true,
            code: None,
            message: None,
            detail: None,
        };
    }

    // Must end with `</root>` (optional whitespace before `>`)
    if let Some(no_gt) = end_str.strip_suffix('>') {
        let no_gt = no_gt.trim_end();
        if let Some(before_root) = no_gt.strip_suffix(root)
            && before_root.ends_with("</")
        {
            return ImportCheckDiagnostic {
                ok: true,
                code: None,
                message: None,
                detail: None,
            };
        }
    }

    ImportCheckDiagnostic {
        ok: false,
        code: Some("XML_NOT_CLOSED".to_string()),
        message: Some(format!("XML root element <{root}> is not closed")),
        detail: Some(root.to_string()),
    }
}

fn strip_trailing_comment(s: &str) -> Option<&str> {
    if !s.ends_with("-->") {
        return None;
    }
    let idx = s.rfind("<!--")?;
    Some(&s[..idx])
}

/// Check if parsed project has activities (matches `importCheck.js:noActivities`).
pub fn no_activities(activity_count: usize) -> ImportCheckDiagnostic {
    if activity_count == 0 {
        ImportCheckDiagnostic {
            ok: false,
            code: Some("NO_ACTIVITIES".to_string()),
            message: Some("Project has no activities".to_string()),
            detail: None,
        }
    } else {
        ImportCheckDiagnostic {
            ok: true,
            code: None,
            message: None,
            detail: None,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_extensionless_slv_zip_and_sprj_magic() {
        let mut fake_slv = Vec::new();
        fake_slv.extend_from_slice(b"PK\x03\x04");
        fake_slv.extend_from_slice(b"manifest.json...ir/project.json");
        assert!(is_slv_bytes(&fake_slv, "archive.bin"));
        assert_eq!(detect_format(&fake_slv, "archive.bin").kind, "SLV");

        let sprj = b"\x16\x9a\x53\x2e\x0e\x00\x00\x00";
        assert!(is_sprj_bytes(sprj));
        assert_eq!(detect_format(sprj, "plan.bin").kind, "SPJ");
    }

    #[test]
    fn malformed_mspxml_and_mpp_and_ifc_never_panic() {
        let non_ascii_time_xml = r#"<?xml version="1.0"?><Project xmlns="http://schemas.microsoft.com/project"><Calendars><Calendar><UID>1</UID><WeekDays><WeekDay><DayType>2</DayType><DayWorking>1</DayWorking><WorkingTimes><WorkingTime><FromTime>€8:00</FromTime><ToTime>€7:00</ToTime></WorkingTime></WorkingTimes></WeekDay></WeekDays></Calendar></Calendars><Tasks><Task><UID>1</UID><Name>T1</Name><Duration>PT8H0M0S</Duration></Task></Tasks></Project>"#;
        let _ = crate::mspxml::parse_mspxml_tables(non_ascii_time_xml);
        let _ = crate::mpp::decode_progress(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1");
        let bad_ifc = "ISO-10303-21;\nENDSEC;\nDATA;\n#1=IFCPROJECT('a',$,'b');\n";
        let res = crate::ifc43::parse_ifc43_schedule(bad_ifc);
        assert!(!res.ok || res.activities.is_empty());
    }
}
