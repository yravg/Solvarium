//! Tagged values of a `.sprj` record (`readTag` in `app/src/io/sprj.js`): `tag u16, type u16, value`.
//! The low nibble of the type is the value kind; bit 0x100 marks a string Spider hides from its tables.

use serde::Serialize;

use crate::access::Secret;

/// One tagged value. A hidden string (type bit 0x100) is a [`Secret`]: never printed, redacted in serde.
#[derive(Debug, Clone, Serialize)]
pub enum Value {
    Str(String),
    Hidden(Secret),
    Int(i32),
    /// seconds since 1970-01-01 (UTC wall clock of the file)
    Time(u32),
    Num(f64),
    Times(Vec<u32>),
}

pub(crate) fn u16_at(b: &[u8], p: usize) -> Option<u16> {
    Some(u16::from_le_bytes(
        b.get(p..p.checked_add(2)?)?.try_into().ok()?,
    ))
}

pub(crate) fn u32_at(b: &[u8], p: usize) -> Option<u32> {
    Some(u32::from_le_bytes(
        b.get(p..p.checked_add(4)?)?.try_into().ok()?,
    ))
}

/// windows-1252 as WHATWG's TextDecoder reads it (the code page of Spider's own JSON export)
fn cp1252(bytes: &[u8]) -> String {
    const HIGH: [u16; 32] = [
        0x20AC, 0x0081, 0x201A, 0x0192, 0x201E, 0x2026, 0x2020, 0x2021, 0x02C6, 0x2030, 0x0160,
        0x2039, 0x0152, 0x008D, 0x017D, 0x008F, 0x0090, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022,
        0x2013, 0x2014, 0x02DC, 0x2122, 0x0161, 0x203A, 0x0153, 0x009D, 0x017E, 0x0178,
    ];
    bytes
        .iter()
        .map(|&x| match x {
            0x80..=0x9F => {
                char::from_u32(u32::from(HIGH[usize::from(x - 0x80)])).unwrap_or('\u{FFFD}')
            }
            _ => char::from(x),
        })
        .collect()
}

/// One tag at `p`, its value ending at or before `limit` -> (tag, value, next offset); None = not a tag.
pub(crate) fn read_tag(b: &[u8], p: usize, limit: usize) -> Option<(u16, Value, usize)> {
    let limit = limit.min(b.len());
    let tag = u16_at(b, p)?;
    let typ = u16_at(b, p + 2)?;
    let (val, q) = match typ & 0x0F {
        5 => {
            let n = usize::from(u16_at(b, p + 4)?);
            let s = cp1252(b.get(p + 6..p + 6 + n)?);
            let v = if typ & 0x100 != 0 {
                Value::Hidden(Secret(s))
            } else {
                Value::Str(s)
            };
            (v, p + 6 + n)
        }
        3 => (Value::Int(u32_at(b, p + 4)?.cast_signed()), p + 8),
        4 => (Value::Time(u32_at(b, p + 4)?), p + 8),
        1 => (
            Value::Num(f64::from_le_bytes(b.get(p + 4..p + 12)?.try_into().ok()?)),
            p + 12,
        ),
        0x0C => {
            let n = usize::try_from(u32_at(b, p + 4)?).ok()?;
            if n > 5000 {
                return None;
            }
            let v = (0..n)
                .map(|i| u32_at(b, p + 8 + 4 * i))
                .collect::<Option<Vec<_>>>()?;
            (Value::Times(v), p + 8 + 4 * n)
        }
        _ => return None,
    };
    (q <= limit).then_some((tag, val, q))
}
