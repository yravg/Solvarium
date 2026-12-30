//! PDFcraft pure-Rust PDF layer probe, CMS signature integrity verifier, positional
//! anchor mapper, twin cross-checker, OCR planner, and image ink/despeckle kernels
//! (port of `app/src/io/fieldPdf.ts`).

use std::collections::BTreeMap;
use std::fmt;

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};
use solvarium_core::safe_zip::sha256_bytes;

use crate::xlsx_xml::MAX_UPLOAD_BYTES;

pub const BLANK_INK: f64 = 0.002;
pub const SIG_INK: f64 = 0.01;
pub const OCR_LOW: f64 = 70.0;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FieldPdfError(pub String);

impl fmt::Display for FieldPdfError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}", self.0)
    }
}

impl std::error::Error for FieldPdfError {}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PdfWord {
    pub str: String,
    pub x: f64,
    pub y: f64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PdfSignatureInfo {
    pub field: String,
    pub when: Option<String>,
    pub intact: bool,
    #[serde(rename = "coversToEnd")]
    pub covers_to_end: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PdfSignaturesResult {
    pub signatures: Vec<PdfSignatureInfo>,
    #[serde(rename = "unchangedSinceLast")]
    pub unchanged_since_last: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct PixelRect {
    pub left: usize,
    pub top: usize,
    pub width: usize,
    pub height: usize,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CrossCheckResult {
    pub equal: usize,
    pub rounding: usize,
    pub differ: usize,
    pub total: usize,
}

fn guard_pdf(bytes: &[u8]) -> Result<&[u8], FieldPdfError> {
    if bytes.len() > MAX_UPLOAD_BYTES {
        return Err(FieldPdfError(format!(
            "the PDF is larger than {} MB",
            MAX_UPLOAD_BYTES / 1_048_576
        )));
    }
    if bytes.len() < 4 || &bytes[0..4] != b"%PDF" {
        return Err(FieldPdfError("not a PDF file".to_string()));
    }
    Ok(bytes)
}

fn bytes_to_latin1(u8s: &[u8]) -> String {
    u8s.iter().map(|&b| b as char).collect()
}

fn has_word_boundary(s: &str, needle: &str) -> bool {
    let bytes = s.as_bytes();
    let mut pos = 0;
    while let Some(rel) = s[pos..].find(needle) {
        let end = pos + rel + needle.len();
        if end >= bytes.len() || !(bytes[end].is_ascii_alphanumeric() || bytes[end] == b'_') {
            return true;
        }
        pos += rel + 1;
    }
    false
}

fn has_subtype_image(raw: &str) -> bool {
    let mut pos = 0;
    while let Some(rel) = raw[pos..].find("/Subtype") {
        let mut i = pos + rel + "/Subtype".len();
        let bytes = raw.as_bytes();
        while i < bytes.len() && bytes[i].is_ascii_whitespace() {
            i += 1;
        }
        if raw[i..].starts_with("/Image") {
            let end = i + "/Image".len();
            if end >= bytes.len() || !(bytes[end].is_ascii_alphanumeric() || bytes[end] == b'_') {
                return true;
            }
        }
        pos += rel + 1;
    }
    false
}

/// Probe whether a PDF has text fonts, image XObjects, both, or neither.
pub fn probe_layer(bytes: &[u8]) -> Result<&'static str, FieldPdfError> {
    let u8s = guard_pdf(bytes)?;
    let raw = bytes_to_latin1(u8s);
    let font = has_word_boundary(&raw, "/Font");
    let img = has_subtype_image(&raw);
    Ok(match (font, img) {
        (true, true) => "mixed",
        (true, false) => "text",
        (false, true) => "image",
        (false, false) => "none",
    })
}

const MD_OID: [u8; 11] = [
    0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x09, 0x04,
];

fn message_digest(der: &[u8]) -> Option<&[u8]> {
    if der.len() < MD_OID.len() + 36 {
        return None;
    }
    for i in 0..=der.len() - MD_OID.len() - 36 {
        if der[i..i + MD_OID.len()] != MD_OID {
            continue;
        }
        let j = i + MD_OID.len();
        if der[j] == 0x31 && der[j + 2] == 0x04 && der[j + 3] == 0x20 {
            return Some(&der[j + 4..j + 36]);
        }
    }
    None
}

fn parse_pdf_date(s: Option<&str>) -> Option<String> {
    let src = s?;
    let idx = src.find("D:")?;
    let rest = &src[idx + 2..];
    if rest.len() < 12 || !rest.as_bytes()[..12].iter().all(|b| b.is_ascii_digit()) {
        return None;
    }
    let y = &rest[0..4];
    let mo = &rest[4..6];
    let d = &rest[6..8];
    let hh = &rest[8..10];
    let mm = &rest[10..12];
    let mut pos = 12;
    if rest.len() >= 14 && rest.as_bytes()[12..14].iter().all(|b| b.is_ascii_digit()) {
        pos = 14;
    }
    let tz = if let Some(&sign) = rest.as_bytes().get(pos) {
        if sign == b'+' || sign == b'-' {
            let after = &rest[pos + 1..];
            let digits: String = after
                .chars()
                .filter(|c| c.is_ascii_digit())
                .take(4)
                .collect();
            if digits.len() == 4 {
                format!("{}{}:{}", sign as char, &digits[0..2], &digits[2..4])
            } else {
                "Z".to_string()
            }
        } else {
            "Z".to_string()
        }
    } else {
        "Z".to_string()
    };
    Some(format!("{y}-{mo}-{d}T{hh}:{mm}{tz}"))
}

fn parse_byte_ranges(raw: &str) -> Vec<(usize, [usize; 4])> {
    let mut out = Vec::new();
    let bytes = raw.as_bytes();
    let mut pos = 0;
    while let Some(rel) = raw[pos..].find("/ByteRange") {
        let start = pos + rel;
        let mut i = start + "/ByteRange".len();
        while i < bytes.len() && bytes[i].is_ascii_whitespace() {
            i += 1;
        }
        if bytes.get(i) != Some(&b'[') {
            pos = start + 1;
            continue;
        }
        i += 1;
        let mut nums = Vec::with_capacity(4);
        while nums.len() < 4 {
            while i < bytes.len() && bytes[i].is_ascii_whitespace() {
                i += 1;
            }
            let ns = i;
            while i < bytes.len() && bytes[i].is_ascii_digit() {
                i += 1;
            }
            if i == ns {
                break;
            }
            if let Ok(v) = raw[ns..i].parse::<usize>() {
                nums.push(v);
            } else {
                break;
            }
        }
        while i < bytes.len() && bytes[i].is_ascii_whitespace() {
            i += 1;
        }
        if nums.len() == 4 && bytes.get(i) == Some(&b']') {
            out.push((start, [nums[0], nums[1], nums[2], nums[3]]));
        }
        pos = start + 1;
    }
    out
}

fn extract_m_date(dict: &str) -> Option<&str> {
    let bytes = dict.as_bytes();
    let mut pos = 0;
    while let Some(rel) = dict[pos..].find("/M") {
        let mut i = pos + rel + 2;
        if bytes.get(i).is_some_and(|b| b.is_ascii_alphanumeric()) {
            pos += rel + 1;
            continue;
        }
        while i < bytes.len() && bytes[i].is_ascii_whitespace() {
            i += 1;
        }
        if bytes.get(i) == Some(&b'(')
            && let Some(end) = dict[i + 1..].find(')')
        {
            return Some(&dict[i + 1..i + 1 + end]);
        }
        pos += rel + 1;
    }
    None
}

/// Verify every `/ByteRange` CMS SHA-256 signature in a PDF without modifying the file.
pub fn read_signatures(bytes: &[u8]) -> Result<PdfSignaturesResult, FieldPdfError> {
    let u8s = guard_pdf(bytes)?;
    let raw = bytes_to_latin1(u8s);
    let mut out = Vec::new();
    for (idx, [a, b, c, d]) in parse_byte_ranges(&raw) {
        let field = format!("Signature{}", out.len() + 1);
        if a != 0 || b > c || c.saturating_add(d) > u8s.len() {
            out.push(PdfSignatureInfo {
                field,
                when: None,
                intact: false,
                covers_to_end: false,
            });
            continue;
        }
        let start = raw[..idx].rfind("<<").unwrap_or(0);
        let search_from = c.max(idx).min(raw.len());
        let end = raw[search_from..]
            .find(">>")
            .map(|r| search_from + r)
            .unwrap_or(raw.len());
        let dict = &raw[start..end];
        let hex_slice = if b < c.saturating_sub(1) && c.saturating_sub(1) <= raw.len() {
            &raw[b + 1..c - 1]
        } else {
            ""
        };
        let hex_bytes: Vec<u8> = hex_slice
            .bytes()
            .filter(|ch| ch.is_ascii_hexdigit())
            .collect();
        let mut der = Vec::with_capacity(hex_bytes.len() / 2);
        for pair in hex_bytes.as_chunks::<2>().0 {
            let s = std::str::from_utf8(pair).unwrap_or("00");
            der.push(u8::from_str_radix(s, 16).unwrap_or(0));
        }
        let mut signed = Vec::with_capacity(b + d);
        signed.extend_from_slice(&u8s[0..b]);
        signed.extend_from_slice(&u8s[c..c + d]);
        let got = sha256_bytes(&signed);
        let intact = message_digest(&der).is_some_and(|want| want == got);
        out.push(PdfSignatureInfo {
            field,
            when: parse_pdf_date(extract_m_date(dict)),
            intact,
            covers_to_end: c + d == u8s.len(),
        });
    }
    let unchanged_since_last = out.last().is_some_and(|s| s.covers_to_end);
    Ok(PdfSignaturesResult {
        signatures: out,
        unchanged_since_last,
    })
}

fn norm_upper(s: &str) -> String {
    s.split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_ascii_uppercase()
}

fn same_line(a: &PdfWord, b: &PdfWord) -> bool {
    (a.y - b.y).abs() <= 3.0
}

fn is_hhmm(s: &str) -> bool {
    let b = s.as_bytes();
    b.len() == 5
        && b[0].is_ascii_digit()
        && b[1].is_ascii_digit()
        && b[2] == b':'
        && b[3].is_ascii_digit()
        && b[4].is_ascii_digit()
}

fn is_plain_number(s: &str) -> bool {
    if s.is_empty() {
        return false;
    }
    let mut dot = false;
    let mut digits = 0;
    for b in s.bytes() {
        if b.is_ascii_digit() {
            digits += 1;
        } else if b == b'.' && !dot && digits > 0 {
            dot = true;
        } else {
            return false;
        }
    }
    digits > 0 && !s.ends_with('.')
}

/// Map positional PDF words against a form profile (`anchors`, `right`, `table`, `timelog`).
pub fn anchor_map(words: &[PdfWord], profile: &Value) -> Value {
    let find = |label: &str| -> Option<(usize, &PdfWord)> {
        let target = norm_upper(label);
        words
            .iter()
            .enumerate()
            .find(|(_, w)| norm_upper(&w.str) == target)
    };

    let mut anchors = Vec::new();
    let mut missing = Vec::new();
    if let Some(arr) = profile.get("anchors").and_then(Value::as_array) {
        for item in arr {
            let Some(l) = item.as_str() else { continue };
            if let Some((_, w)) = find(l) {
                anchors.push(json!({ "label": l, "x": w.x, "y": w.y }));
            } else {
                missing.push(Value::String(l.to_string()));
            }
        }
    }

    let mut values = Map::new();
    if let Some(right) = profile.get("right").and_then(Value::as_object) {
        for (field, label_v) in right {
            let label = label_v.as_str().unwrap_or("");
            let val = if let Some((wi, w)) = find(label) {
                let mut cands: Vec<&PdfWord> = words
                    .iter()
                    .enumerate()
                    .filter(|(oi, o)| *oi != wi && same_line(o, w) && o.x > w.x)
                    .map(|(_, o)| o)
                    .collect();
                cands.sort_by(|p, q| p.x.total_cmp(&q.x));
                cands
                    .first()
                    .map(|v| Value::String(v.str.clone()))
                    .unwrap_or(Value::Null)
            } else {
                Value::Null
            };
            values.insert(field.clone(), val);
        }
    }

    let mut columns = Map::new();
    if let Some(tbl) = profile.get("table").and_then(Value::as_object) {
        let mut heads: Vec<(&str, &PdfWord)> = Vec::new();
        if let Some(harr) = tbl.get("headers").and_then(Value::as_array) {
            for hv in harr {
                if let Some(h) = hv.as_str()
                    && let Some((_, w)) = find(h)
                {
                    heads.push((h, w));
                    columns.insert(h.to_string(), json!(w.x));
                }
            }
        }
        if let Some(rarr) = tbl.get("rows").and_then(Value::as_array) {
            for rv in rarr {
                let Some(r) = rv.as_str() else { continue };
                let Some((li, lab)) = find(r) else { continue };
                let cells: Vec<&PdfWord> = words
                    .iter()
                    .enumerate()
                    .filter(|(oi, o)| *oi != li && same_line(o, lab) && o.x > lab.x)
                    .map(|(_, o)| o)
                    .collect();
                let row_vals: Vec<Value> = heads
                    .iter()
                    .map(|(_, hw)| {
                        let mut hits: Vec<&PdfWord> = cells
                            .iter()
                            .copied()
                            .filter(|o| (o.x - hw.x).abs() < 40.0)
                            .collect();
                        hits.sort_by(|p, q| (p.x - hw.x).abs().total_cmp(&(q.x - hw.x).abs()));
                        hits.first()
                            .map(|h| Value::String(h.str.clone()))
                            .unwrap_or(Value::Null)
                    })
                    .collect();
                values.insert(r.to_string(), Value::Array(row_vals));
            }
        }
    }

    if let Some(tl_label) = profile.get("timelog").and_then(Value::as_str) {
        let mut rows = Vec::new();
        if let Some((_, t)) = find(tl_label) {
            let mut below: Vec<&PdfWord> = words
                .iter()
                .filter(|o| o.y < t.y && is_hhmm(&o.str))
                .collect();
            below.sort_by(|p, q| q.y.total_cmp(&p.y).then_with(|| p.x.total_cmp(&q.x)));
            let mut lines: Vec<Vec<&PdfWord>> = Vec::new();
            for w in below {
                if let Some(line) = lines.iter_mut().find(|l| same_line(l[0], w)) {
                    line.push(w);
                } else {
                    lines.push(vec![w]);
                }
            }
            for line in lines {
                if line.len() >= 2 {
                    let text = words
                        .iter()
                        .filter(|o| {
                            same_line(o, line[0]) && o.x > line[1].x && !is_plain_number(&o.str)
                        })
                        .map(|o| o.str.as_str())
                        .collect::<Vec<_>>()
                        .join(" ");
                    rows.push(json!({
                        "from": line[0].str,
                        "to": line[1].str,
                        "text": text,
                    }));
                }
            }
        }
        values.insert("timelog".to_string(), Value::Array(rows));
    }

    json!({
        "anchors": anchors,
        "missing": missing,
        "columns": columns,
        "values": values,
    })
}

fn parse_num_val(v: Option<&Value>) -> Option<f64> {
    let val = v?;
    match val {
        Value::Number(n) => n.as_f64().filter(|x| x.is_finite()),
        Value::String(s) => {
            let clean = s.replace(',', "");
            let t = clean.trim();
            if t.is_empty() {
                None
            } else {
                t.parse::<f64>().ok().filter(|x| x.is_finite())
            }
        }
        _ => None,
    }
}

fn val_str(v: Option<&Value>) -> String {
    match v {
        None | Some(Value::Null) => String::new(),
        Some(Value::String(s)) => s.clone(),
        Some(Value::Number(n)) => n.to_string(),
        Some(Value::Bool(b)) => b.to_string(),
        Some(other) => other.to_string(),
    }
}

/// Cross-check PDF values against twin workbook values (`equal`, `rounding`, `differ`, `total`).
pub fn cross_check(
    pdf_vals: &BTreeMap<String, Value>,
    twin_vals: &BTreeMap<String, Value>,
) -> CrossCheckResult {
    let mut equal = 0;
    let mut rounding = 0;
    let mut differ = 0;
    for (k, b) in twin_vals {
        let a = pdf_vals.get(k);
        if let (Some(na), Some(nb)) = (parse_num_val(a), parse_num_val(Some(b))) {
            if na == nb {
                equal += 1;
            } else {
                let astr = val_str(a);
                let dp = astr
                    .split_once('.')
                    .map(|(_, frac)| frac.len())
                    .unwrap_or(0);
                let factor = 10f64.powi(dp as i32);
                if (nb * factor).round() / factor == na {
                    rounding += 1;
                } else {
                    differ += 1;
                }
            }
        } else if norm_upper(&val_str(a)) == norm_upper(&val_str(Some(b))) {
            equal += 1;
        } else {
            differ += 1;
        }
    }
    CrossCheckResult {
        equal,
        rounding,
        differ,
        total: twin_vals.len(),
    }
}

/// Evidence grade (`A` automatic, `B` confirm, `C` OCR/manual).
pub fn grade(source: Option<&str>, drift: bool, rounding: bool) -> &'static str {
    if matches!(source, Some("ocr" | "manual")) {
        return "C";
    }
    if drift || rounding || source == Some("file name") {
        "B"
    } else {
        "A"
    }
}

fn find_coa_code(name: &str) -> Option<String> {
    let bytes = name.as_bytes();
    for i in 0..bytes.len() {
        if bytes[i] == b'C'
            && (i == 0 || !(bytes[i - 1].is_ascii_alphanumeric() || bytes[i - 1] == b'_'))
        {
            let mut j = i + 1;
            while j < bytes.len() && bytes[j].is_ascii_digit() {
                j += 1;
            }
            let len = j - (i + 1);
            let end_ok =
                j >= bytes.len() || !(bytes[j].is_ascii_alphanumeric() || bytes[j] == b'_');
            if (4..=5).contains(&len) && end_ok {
                return Some(name[i..j].to_string());
            }
        }
    }
    None
}

/// Build the OCR review plan for an image-only PDF scan.
pub fn ocr_plan(input: &Value) -> Value {
    if input
        .get("twin")
        .is_some_and(|v| !v.is_null() && *v != Value::Bool(false))
    {
        return json!({ "mode": "twin", "review": [], "dropped": 0, "signatures": 0 });
    }
    let name = input.get("name").and_then(Value::as_str).unwrap_or("");
    let pages = input
        .get("pages")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    let zones = input
        .get("zones")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();

    let is_blank = |page_opt: Option<u64>| -> bool {
        let Some(p) = page_opt else { return false };
        if p == 0 {
            return false;
        }
        pages
            .get((p - 1) as usize)
            .and_then(|pg| pg.get("ink").and_then(Value::as_f64))
            .is_some_and(|ink| ink < BLANK_INK)
    };

    let dropped = pages
        .iter()
        .filter(|pg| {
            pg.get("ink")
                .and_then(Value::as_f64)
                .is_some_and(|ink| ink < BLANK_INK)
        })
        .count();

    let page_sigs: usize = pages
        .iter()
        .map(|pg| pg.get("sigBoxes").and_then(Value::as_u64).unwrap_or(0) as usize)
        .sum();
    let zone_sigs = zones
        .iter()
        .filter(|z| {
            z.get("kind").and_then(Value::as_str) == Some("signature")
                && !is_blank(z.get("page").and_then(Value::as_u64))
                && z.get("ink").and_then(Value::as_f64).unwrap_or(0.0) >= SIG_INK
        })
        .count();
    let signatures = page_sigs + zone_sigs;

    let mut review = Vec::new();
    for z in &zones {
        if z.get("kind").and_then(Value::as_str) == Some("signature") {
            continue;
        }
        let page = z.get("page").and_then(Value::as_u64);
        if is_blank(page) {
            continue;
        }
        let field = z.get("field").cloned().unwrap_or_else(|| z.clone());
        let cleaned = z
            .get("text")
            .and_then(Value::as_str)
            .map(|s| s.split_whitespace().collect::<Vec<_>>().join(" "))
            .filter(|s| !s.is_empty());
        let conf = z
            .get("confidence")
            .and_then(Value::as_f64)
            .map(|c| c.round() as i64);
        review.push(json!({
            "field": field,
            "page": page,
            "value": cleaned,
            "confidence": conf,
            "source": "ocr",
            "needsConfirmation": true,
        }));
    }

    if name.to_ascii_lowercase().contains("coa")
        && let Some(coa) = find_coa_code(name)
    {
        review.push(json!({
            "field": "CoA number",
            "value": coa,
            "source": "file name",
            "needsConfirmation": true,
        }));
    }

    json!({
        "mode": if zones.is_empty() { "name" } else { "ocr" },
        "review": review,
        "dropped": dropped,
        "signatures": signatures,
    })
}

/// Share of dark pixels (`luminance < below`) in an RGBA buffer inside `rect`.
pub fn ink_of(rgba: &[u8], w: usize, h: usize, rect: Option<PixelRect>, below: f64) -> f64 {
    let r = rect.unwrap_or(PixelRect {
        left: 0,
        top: 0,
        width: w,
        height: h,
    });
    let x0 = r.left.min(w);
    let y0 = r.top.min(h);
    let x1 = r.left.saturating_add(r.width).min(w);
    let y1 = r.top.saturating_add(r.height).min(h);
    let mut dark = 0usize;
    for y in y0..y1 {
        for x in x0..x1 {
            let i = (y * w + x) * 4;
            if i + 3 >= rgba.len() {
                continue;
            }
            let lum = 0.299 * (rgba[i] as f64)
                + 0.587 * (rgba[i + 1] as f64)
                + 0.114 * (rgba[i + 2] as f64);
            if lum < below && rgba[i + 3] > 0 {
                dark += 1;
            }
        }
    }
    let n = x1.saturating_sub(x0) * y1.saturating_sub(y0);
    if n == 0 { 0.0 } else { dark as f64 / n as f64 }
}

/// Convert fractional page box `[x, y, w, h]` to pixel [`PixelRect`].
pub fn rect_of(box_frac: [f64; 4], w: usize, h: usize) -> PixelRect {
    PixelRect {
        left: (box_frac[0] * w as f64).round().max(0.0) as usize,
        top: (box_frac[1] * h as f64).round().max(0.0) as usize,
        width: ((box_frac[2] * w as f64).round() as usize).max(1),
        height: ((box_frac[3] * h as f64).round() as usize).max(1),
    }
}

/// Remove isolated 1-4 pixel speckles from an RGBA scan image.
pub fn despeckle(rgba: &[u8], w: usize, h: usize) -> Vec<u8> {
    let total = w.saturating_mul(h);
    let mut dark = vec![0u8; total];
    let mut out = rgba.to_vec();
    for (p, slot) in dark.iter_mut().enumerate() {
        let i = p * 4;
        if i + 2 >= rgba.len() {
            break;
        }
        let lum =
            0.299 * (rgba[i] as f64) + 0.587 * (rgba[i + 1] as f64) + 0.114 * (rgba[i + 2] as f64);
        *slot = if lum < 160.0 { 1 } else { 0 };
    }
    for y in 0..h {
        for x in 0..w {
            if dark[y * w + x] == 0 {
                continue;
            }
            let mut n = 0u8;
            for dy in -1isize..=1 {
                for dx in -1isize..=1 {
                    let yy = y as isize + dy;
                    let xx = x as isize + dx;
                    if yy >= 0 && yy < h as isize && xx >= 0 && xx < w as isize {
                        n += dark[yy as usize * w + xx as usize];
                    }
                }
            }
            if n <= 4 {
                let i = (y * w + x) * 4;
                if i + 2 < out.len() {
                    out[i] = 255;
                    out[i + 1] = 255;
                    out[i + 2] = 255;
                }
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn probe_and_grade_and_crosscheck() {
        assert_eq!(
            probe_layer(b"%PDF-1.7 /Font /F1 /Subtype /Image").unwrap(),
            "mixed"
        );
        assert_eq!(probe_layer(b"%PDF-1.7 /Font /F1").unwrap(), "text");
        assert!(probe_layer(b"not a pdf").is_err());
        assert_eq!(grade(Some("ocr"), false, false), "C");
        assert_eq!(grade(Some("text"), false, true), "B");
        assert_eq!(grade(Some("text"), false, false), "A");

        let mut pdf_v = BTreeMap::new();
        pdf_v.insert("a".to_string(), json!("12.3"));
        pdf_v.insert("b".to_string(), json!("OK"));
        let mut twin_v = BTreeMap::new();
        twin_v.insert("a".to_string(), json!(12.34));
        twin_v.insert("b".to_string(), json!("ok"));
        let cc = cross_check(&pdf_v, &twin_v);
        assert_eq!(
            cc,
            CrossCheckResult {
                equal: 1,
                rounding: 1,
                differ: 0,
                total: 2,
            }
        );
    }

    #[test]
    fn despeckle_clears_single_dot() {
        let mut img = vec![255u8; 3 * 3 * 4];
        // center pixel dark
        let c = 4 * 4;
        img[c] = 0;
        img[c + 1] = 0;
        img[c + 2] = 0;
        let cleaned = despeckle(&img, 3, 3);
        assert_eq!(cleaned[c], 255);
    }
}
