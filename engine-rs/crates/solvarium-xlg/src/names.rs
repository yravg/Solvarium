//! Defined names that follow their bars, equal to `app/src/io/xlsxNames.js` `remapNames` (RS-XLG.2).

use serde_json::{Value, json};

/// A one-cell reference `'Sheet'!$C$5` / `Sheet!C5` split as the JS regex `CELL` splits it
struct Cell<'a> {
    sheet: String,
    d1: &'a str,
    letters: &'a str,
    d2: &'a str,
    row: &'a str,
}

/// `$?[A-Z]{1,3}$?[1-9][0-9]*` filling the whole of `s`
fn cell_part(s: &str) -> Option<(&str, &str, &str, &str)> {
    let b = s.as_bytes();
    let mut i = 0;
    let d1 = if b.first() == Some(&b'$') {
        i = 1;
        "$"
    } else {
        ""
    };
    let l0 = i;
    while i < b.len() && i - l0 < 3 && b[i].is_ascii_uppercase() {
        i += 1;
    }
    if i == l0 || b.get(i).is_some_and(u8::is_ascii_uppercase) {
        return None;
    }
    let letters = &s[l0..i];
    let d2 = if b.get(i) == Some(&b'$') {
        i += 1;
        "$"
    } else {
        ""
    };
    let r0 = i;
    if !b.get(i).is_some_and(|c| (b'1'..=b'9').contains(c)) {
        return None;
    }
    while i < b.len() && b[i].is_ascii_digit() {
        i += 1;
    }
    (i == b.len()).then(|| (d1, letters, d2, &s[r0..]))
}

/// The quoted sheet names `'...'` at the start of `s` that are followed by `!`: (unquoted name, byte offset after the `!`),
/// longest first (the order the regex backtracks in)
pub(crate) fn quoted_prefixes(s: &str) -> Vec<(String, usize)> {
    let b = s.as_bytes();
    let mut out = Vec::new();
    if b.first() != Some(&b'\'') {
        return out;
    }
    let mut i = 1;
    let mut name = String::new();
    while i < b.len() {
        if b[i] == b'\'' {
            if i > 1 && b.get(i + 1) == Some(&b'!') {
                out.push((name.clone(), i + 2));
            }
            if b.get(i + 1) == Some(&b'\'') {
                name.push('\'');
                i += 2;
                continue;
            }
            break;
        }
        let ch = s[i..].chars().next().unwrap_or_default();
        name.push(ch);
        i += ch.len_utf8();
    }
    out.reverse();
    out
}

fn parse_cell(r: &str) -> Option<Cell<'_>> {
    for (sheet, at) in quoted_prefixes(r) {
        if let Some((d1, letters, d2, row)) = cell_part(&r[at..]) {
            return Some(Cell {
                sheet,
                d1,
                letters,
                d2,
                row,
            });
        }
    }
    let bang = r.find('!')?;
    let sheet = &r[..bang];
    if sheet.is_empty() || sheet.contains('\'') {
        return None;
    }
    let (d1, letters, d2, row) = cell_part(&r[bang + 1..])?;
    Some(Cell {
        sheet: sheet.to_string(),
        d1,
        letters,
        d2,
        row,
    })
}

struct Span<'a> {
    key: &'a Value,
    row: f64,
    col: f64,
    col_end: f64,
}

fn spans(v: &Value) -> Vec<Span<'_>> {
    v.as_array()
        .map(|a| {
            a.iter()
                .map(|s| Span {
                    key: &s["key"],
                    row: s["row"].as_f64().unwrap_or(f64::NAN),
                    col: s["col"].as_f64().unwrap_or(f64::NAN),
                    col_end: s["colEnd"].as_f64().unwrap_or(f64::NAN),
                })
                .collect()
        })
        .unwrap_or_default()
}

fn num_text(v: f64) -> String {
    #[allow(
        clippy::cast_possible_truncation,
        reason = "whole numbers only, as row / column numbers are"
    )]
    if v.fract() == 0.0 && v.abs() < 1e15 {
        format!("{}", v as i64)
    } else {
        format!("{v}")
    }
}

/// `remapNames({ names, sheet, oldSpans, newSpans })`: the JSON in and out of the JS function
pub fn remap_names(input: &Value) -> Result<Value, String> {
    let target = crate::low(input["sheet"].as_str().unwrap_or_default());
    let old = spans(&input["oldSpans"]);
    let fresh = spans(&input["newSpans"]);
    let empty = Vec::new();
    let names = input["names"].as_array().unwrap_or(&empty);
    let (mut out, mut orphans, mut moved) = (Vec::new(), Vec::new(), 0_i64);
    for n in names {
        let (name, r) = (&n["name"], n["ref"].as_str().unwrap_or_default());
        let hit = parse_cell(r).and_then(|c| {
            if crate::low(&c.sheet) != target {
                return None;
            }
            #[allow(clippy::cast_precision_loss, reason = "column numbers of 3 letters")]
            let (row, col) = (
                c.row.parse::<f64>().unwrap_or(f64::NAN),
                crate::col_idx(c.letters) as f64,
            );
            old.iter()
                .find(|s| s.row == row && s.col <= col && col <= s.col_end)
                .map(|s| (c, s))
        });
        let Some((c, o)) = hit else {
            out.push(json!({ "name": name, "ref": r }));
            continue;
        };
        // a Map built from the list keeps the last span of a key
        let Some(now) = fresh.iter().rev().find(|s| s.key == o.key) else {
            orphans.push(json!({ "name": name, "ref": r, "reason": "bar not written" }));
            out.push(json!({ "name": name, "ref": r }));
            continue;
        };
        let tail = c.d1.len() + c.letters.len() + c.d2.len() + c.row.len();
        #[allow(
            clippy::cast_possible_truncation,
            reason = "column numbers are whole and small"
        )]
        let col = crate::col_name(now.col as i64);
        let new_ref = format!(
            "{}{}{}{}{}",
            &r[..r.len() - tail],
            c.d1,
            col,
            c.d2,
            num_text(now.row)
        );
        if new_ref != r {
            moved += 1;
        }
        out.push(json!({ "name": name, "ref": new_ref }));
    }
    let total = i64::try_from(names.len()).unwrap_or(i64::MAX);
    let n_orphans = i64::try_from(orphans.len()).unwrap_or(i64::MAX);
    Ok(
        json!({ "names": out, "moved": moved, "kept": total - moved - n_orphans, "orphans": orphans }),
    )
}
