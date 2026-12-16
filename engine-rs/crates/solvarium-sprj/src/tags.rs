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
pub(crate) fn cp1252(bytes: &[u8]) -> String {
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

/// windows-1251 decoder for Russian Spider Project templates
pub(crate) fn cp1251(bytes: &[u8]) -> String {
    const LOW_EXT: [u16; 64] = [
        0x0402, 0x0403, 0x201A, 0x0453, 0x201E, 0x2026, 0x2020, 0x2021, 0x20AC, 0x2030, 0x0409,
        0x2039, 0x040A, 0x040C, 0x040B, 0x040F, 0x0452, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022,
        0x2013, 0x2014, 0x0098, 0x2122, 0x0459, 0x203A, 0x045A, 0x045C, 0x045B, 0x045F, 0x00A0,
        0x040E, 0x045E, 0x0408, 0x00A4, 0x0490, 0x00A6, 0x00A7, 0x0401, 0x00A9, 0x0404, 0x00AB,
        0x00AC, 0x00AD, 0x00AE, 0x0407, 0x00B0, 0x00B1, 0x0406, 0x0456, 0x0491, 0x00B5, 0x00B6,
        0x00B7, 0x0451, 0x2116, 0x0454, 0x00BB, 0x0458, 0x0405, 0x0455, 0x0457,
    ];
    bytes
        .iter()
        .map(|&x| match x {
            0x00..=0x7F => char::from(x),
            0x80..=0xBF => {
                char::from_u32(u32::from(LOW_EXT[usize::from(x - 0x80)])).unwrap_or('\u{FFFD}')
            }
            0xC0..=0xFF => char::from_u32(0x0410 + u32::from(x - 0xC0)).unwrap_or('\u{FFFD}'),
        })
        .collect()
}

pub(crate) fn decode_text(bytes: &[u8], encoding: &str) -> String {
    if encoding.eq_ignore_ascii_case("windows-1251") || encoding.eq_ignore_ascii_case("cp1251") {
        cp1251(bytes)
    } else {
        cp1252(bytes)
    }
}

/// Encode a Rust string to single-byte cp1252 (matching `sprjWrite.js` `enc`)
pub(crate) fn encode_cp1252(s: &str) -> Vec<u8> {
    const HIGH: [u16; 32] = [
        0x20AC, 0x0081, 0x201A, 0x0192, 0x201E, 0x2026, 0x2020, 0x2021, 0x02C6, 0x2030, 0x0160,
        0x2039, 0x0152, 0x008D, 0x017D, 0x008F, 0x0090, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022,
        0x2013, 0x2014, 0x02DC, 0x2122, 0x0161, 0x203A, 0x0153, 0x009D, 0x017E, 0x0178,
    ];
    s.chars()
        .map(|c| {
            let cp = c as u32;
            if cp < 256 && !(0x80..0xA0).contains(&cp) {
                cp as u8
            } else if let Some(pos) = HIGH.iter().position(|&h| u32::from(h) == cp) {
                0x80 + (pos as u8)
            } else {
                b'?'
            }
        })
        .collect()
}

/// Read one tag with its raw `typ` preserved: `(tag, typ, value, next_offset)`.
pub(crate) fn read_tag_raw(
    b: &[u8],
    p: usize,
    limit: usize,
    encoding: &str,
) -> Option<(u16, u16, Value, usize)> {
    let limit = limit.min(b.len());
    let tag = u16_at(b, p)?;
    let typ = u16_at(b, p + 2)?;
    let (val, q) = match typ & 0x0F {
        5 => {
            let n = usize::from(u16_at(b, p + 4)?);
            let s = decode_text(b.get(p + 6..p + 6 + n)?, encoding);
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
    (q <= limit).then_some((tag, typ, val, q))
}

/// Write one tag to `out`, exact inverse of `read_tag_raw`.
pub(crate) fn write_tag_raw(out: &mut Vec<u8>, tag: u16, typ: u16, val: &Value) {
    out.extend_from_slice(&tag.to_le_bytes());
    out.extend_from_slice(&typ.to_le_bytes());
    match (typ & 0x0F, val) {
        (5, Value::Str(s)) => {
            let enc = encode_cp1252(s);
            let len = enc.len().min(usize::from(u16::MAX));
            out.extend_from_slice(&(len as u16).to_le_bytes());
            out.extend_from_slice(&enc[..len]);
        }
        (5, Value::Hidden(sec)) => {
            let enc = encode_cp1252(sec.expose());
            let len = enc.len().min(usize::from(u16::MAX));
            out.extend_from_slice(&(len as u16).to_le_bytes());
            out.extend_from_slice(&enc[..len]);
        }
        (3, Value::Int(i)) => out.extend_from_slice(&i.to_le_bytes()),
        (4, Value::Time(t)) => out.extend_from_slice(&t.to_le_bytes()),
        (1, Value::Num(n)) => out.extend_from_slice(&n.to_le_bytes()),
        (0x0C, Value::Times(ts)) => {
            out.extend_from_slice(&(ts.len() as u32).to_le_bytes());
            for &t in ts {
                out.extend_from_slice(&t.to_le_bytes());
            }
        }
        _ => {}
    }
}

/// One tag at `p`, its value ending at or before `limit` -> (tag, value, next offset); None = not a tag.
pub(crate) fn read_tag(b: &[u8], p: usize, limit: usize) -> Option<(u16, Value, usize)> {
    let (tag, _typ, val, q) = read_tag_raw(b, p, limit, "windows-1252")?;
    Some((tag, val, q))
}
