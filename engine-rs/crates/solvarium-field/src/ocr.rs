//! OCR plan of an image-only scan = `app/src/io/fieldPdf.js` (`inkOf`, `ocrPlan`; XLG-108). The page rendering and the text
//! recognition stay JS (pdf.js and tesseract.js in the browser); these are the numeric cores that decide what goes to Review.
//! Not ported: `rectOf`, `zonesFor`, `ocrScan`.

use serde_json::{Map, Value};

use crate::{js_str, num, text, to_number, truthy};

/// A page under this share of dark pixels is blank and dropped
pub const BLANK_INK: f64 = 0.002;
/// A signature box with at least this share of dark pixels holds a signature
pub const SIG_INK: f64 = 0.01;

/// Share of dark pixels (luminance under 128, alpha above 0) of an RGBA buffer inside `rect` (left, top, width, height),
/// clipped to the `w` x `h` image; a missing pixel is not dark, an empty rect gives 0.
#[must_use]
pub fn ink_of(rgba: &[Value], w: f64, h: f64, rect: Option<[f64; 4]>) -> f64 {
    let [left, top, width, height] = rect.unwrap_or([0.0, 0.0, w, h]);
    let (x0, y0, x1, y1) = (
        left.max(0.0),
        top.max(0.0),
        w.min(left + width),
        h.min(top + height),
    );
    let px = |i: f64| -> f64 {
        if i.fract() != 0.0 || i < 0.0 {
            return f64::NAN;
        }
        #[allow(
            clippy::cast_possible_truncation,
            clippy::cast_sign_loss,
            reason = "whole and not negative"
        )]
        rgba.get(i as usize)
            .map_or(f64::NAN, |v| to_number(Some(v)))
    };
    let mut dark = 0.0;
    let mut y = y0;
    while y < y1 {
        let mut x = x0;
        while x < x1 {
            let i = (y * w + x) * 4.0;
            if 0.299 * px(i) + 0.587 * px(i + 1.0) + 0.114 * px(i + 2.0) < 128.0
                && px(i + 3.0) > 0.0
            {
                dark += 1.0;
            }
            x += 1.0;
        }
        y += 1.0;
    }
    let n = (x1 - x0).max(0.0) * (y1 - y0).max(0.0);
    if n != 0.0 && !n.is_nan() {
        dark / n
    } else {
        0.0
    }
}

/// JS `/\b(C\d{4,5})\b/` on `s`: the first C followed by 4 or 5 ASCII digits, word-bounded on both sides
fn coa_number(s: &str) -> Option<String> {
    let c: Vec<char> = s.chars().collect();
    let word = |i: usize| {
        c.get(i)
            .is_some_and(|ch| ch.is_ascii_alphanumeric() || *ch == '_')
    };
    (0..c.len()).find_map(|i| {
        if c[i] != 'C' || (i > 0 && word(i - 1)) {
            return None;
        }
        let run = c[i + 1..]
            .iter()
            .take_while(|ch| ch.is_ascii_digit())
            .count();
        ((4..=5).contains(&run) && !word(i + 1 + run)).then(|| c[i..=i + run].iter().collect())
    })
}

/// `String(s).replace(/\s+/g, ' ').trim()` for text without the few JS-only spaces
fn clean(v: Option<&Value>) -> String {
    text(v).split_whitespace().collect::<Vec<_>>().join(" ")
}

fn get<'a>(v: &'a Value, k: &str) -> Option<&'a Value> {
    v.as_object().and_then(|o| o.get(k))
}

/// `ocrPlan({ name, twin, pages, zones })`: mode, the values sent to Review (always to confirm), blank pages dropped and the
/// signatures seen (boxes on the page plus signature zones with ink; a signature zone is never read).
#[must_use]
pub fn ocr_plan(input: &Value) -> Value {
    let g = |k: &str| get(input, k);
    let mut out = Map::new();
    if truthy(g("twin")) {
        out.insert("mode".into(), "twin".into());
        out.insert("review".into(), Value::Array(vec![]));
        out.insert("dropped".into(), 0.into());
        out.insert("signatures".into(), 0.into());
        return Value::Object(out);
    }
    let none = Vec::new();
    let pages = g("pages").and_then(Value::as_array).unwrap_or(&none);
    let zones = g("zones").and_then(Value::as_array).unwrap_or(&none);
    let below = |p: &Value| to_number(get(p, "ink")) < BLANK_INK;
    let blank = |z: &Value| {
        let n = to_number(get(z, "page"));
        truthy(get(z, "page")) && n >= 1.0 && n.fract() == 0.0 && {
            #[allow(
                clippy::cast_possible_truncation,
                clippy::cast_sign_loss,
                reason = "whole and at least 1"
            )]
            pages.get(n as usize - 1).is_some_and(below)
        }
    };
    let kind_sig = |z: &Value| get(z, "kind").and_then(Value::as_str) == Some("signature");
    let dropped = pages.iter().filter(|p| below(p)).count();
    let boxes: f64 = pages
        .iter()
        .map(|p| {
            if truthy(get(p, "sigBoxes")) {
                to_number(get(p, "sigBoxes"))
            } else {
                0.0
            }
        })
        .sum();
    let inked = zones
        .iter()
        .filter(|z| {
            kind_sig(z)
                && !blank(z)
                && (if truthy(get(z, "ink")) {
                    to_number(get(z, "ink"))
                } else {
                    0.0
                }) >= SIG_INK
        })
        .count();
    let mut review: Vec<Value> = zones
        .iter()
        .filter(|z| !kind_sig(z) && !blank(z))
        .map(|z| {
            let mut r = Map::new();
            r.insert(
                "field".into(),
                if truthy(get(z, "field")) {
                    get(z, "field").cloned().unwrap_or(Value::Null)
                } else {
                    z.clone()
                },
            );
            r.insert(
                "page".into(),
                if truthy(get(z, "page")) {
                    get(z, "page").cloned().unwrap_or(Value::Null)
                } else {
                    Value::Null
                },
            );
            let v = clean(get(z, "text"));
            r.insert(
                "value".into(),
                if v.is_empty() {
                    Value::Null
                } else {
                    Value::String(v)
                },
            );
            r.insert(
                "confidence".into(),
                match get(z, "confidence") {
                    None | Some(Value::Null) => Value::Null,
                    c => num((to_number(c) + 0.5).floor()),
                },
            );
            r.insert("source".into(), "ocr".into());
            r.insert("needsConfirmation".into(), true.into());
            Value::Object(r)
        })
        .collect();
    let name = js_str(g("name"));
    if name.to_ascii_lowercase().contains("coa")
        && let Some(no) = coa_number(&name)
    {
        let mut r = Map::new();
        r.insert("field".into(), "CoA number".into());
        r.insert("value".into(), Value::String(no));
        r.insert("source".into(), "file name".into());
        r.insert("needsConfirmation".into(), true.into());
        review.push(Value::Object(r));
    }
    out.insert(
        "mode".into(),
        if zones.is_empty() { "name" } else { "ocr" }.into(),
    );
    out.insert("review".into(), Value::Array(review));
    out.insert("dropped".into(), dropped.into());
    out.insert("signatures".into(), num(boxes + inked as f64));
    Value::Object(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn coa_number_is_word_bounded() {
        assert_eq!(coa_number("CoA-77 C12345 x"), Some("C12345".into()));
        assert_eq!(coa_number("C1234"), Some("C1234".into()));
        assert_eq!(coa_number("C123456 C123 xC1234 C1234_"), None);
    }

    #[test]
    fn a_dark_box_is_its_share_of_the_page() {
        let mut px = vec![json!(255); 10 * 10 * 4];
        px[..3].fill(json!(0));
        assert!((ink_of(&px, 10.0, 10.0, None) - 0.01).abs() < 1e-12);
        assert_eq!(ink_of(&px, 10.0, 10.0, Some([5.0, 5.0, 2.0, 2.0])), 0.0);
        assert_eq!(ocr_plan(&json!({ "twin": true }))["mode"], "twin");
    }
}
