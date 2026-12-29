use std::collections::HashMap;

#[derive(Debug, Clone, Copy)]
struct TiffEntry {
    tag_type: u16,
    count: u32,
    value: u32,
}

pub fn exif_date(b: &[u8]) -> Option<String> {
    if b.len() < 4 || b[0] != 0xFF || b[1] != 0xD8 {
        return None;
    }
    let mut i = 2usize;
    while i + 4 <= b.len() && b[i] == 0xFF {
        let marker = b[i + 1];
        let len = (usize::from(b[i + 2]) << 8) | usize::from(b[i + 3]);
        if marker == 0xDA || len < 2 {
            return None;
        }
        if marker == 0xE1
            && i + 10 <= b.len()
            && &b[i + 4..i + 10] == b"Exif\0\0"
        {
            let end = b.len().min(i.saturating_add(2).saturating_add(len));
            return tiff_date(b, i + 10, end);
        }
        i = i.checked_add(2)?.checked_add(len)?;
    }
    None
}

fn tiff_date(b: &[u8], t: usize, end: usize) -> Option<String> {
    if t + 8 > end {
        return None;
    }
    let le = b[t] == 0x49 && b[t + 1] == 0x49;
    let be = b[t] == 0x4D && b[t + 1] == 0x4D;
    if !le && !be {
        return None;
    }

    let u16_at = |o: usize| -> Option<u16> {
        if o.checked_add(2)? > end {
            return None;
        }
        Some(if le {
            u16::from_le_bytes([b[o], b[o + 1]])
        } else {
            u16::from_be_bytes([b[o], b[o + 1]])
        })
    };

    let u32_at = |o: usize| -> Option<u32> {
        if o.checked_add(4)? > end {
            return None;
        }
        Some(if le {
            u32::from_le_bytes([b[o], b[o + 1], b[o + 2], b[o + 3]])
        } else {
            u32::from_be_bytes([b[o], b[o + 1], b[o + 2], b[o + 3]])
        })
    };

    let read_ifd = |off: u32| -> HashMap<u16, TiffEntry> {
        let mut out = HashMap::new();
        let Some(at) = t.checked_add(off as usize) else {
            return out;
        };
        let Some(n) = u16_at(at) else {
            return out;
        };
        if n > 512 {
            return out;
        }
        for k in 0..usize::from(n) {
            let Some(e) = at.checked_add(2 + k * 12) else {
                break;
            };
            if e + 12 > end {
                break;
            }
            if let (Some(tag), Some(tag_type), Some(count), Some(value)) = (
                u16_at(e),
                u16_at(e + 2),
                u32_at(e + 4),
                u32_at(e + 8),
            ) {
                out.insert(
                    tag,
                    TiffEntry {
                        tag_type,
                        count,
                        value,
                    },
                );
            }
        }
        out
    };

    let read_ascii = |entry: Option<&TiffEntry>| -> Option<String> {
        let e = entry?;
        if e.tag_type != 2 || e.count < 10 || e.count > 64 {
            return None;
        }
        let at = t.checked_add(e.value as usize)?;
        let count = e.count as usize;
        if at.checked_add(count)? > end {
            return None;
        }
        let take = count.min(19);
        Some(b[at..at + take].iter().map(|&c| char::from(c)).collect())
    };

    let parse_day = |s: Option<String>| -> Option<String> {
        let s = s?;
        let bytes = s.as_bytes();
        if bytes.len() < 10 || bytes[4] != b':' || bytes[7] != b':' {
            return None;
        }
        let y: u32 = std::str::from_utf8(&bytes[0..4]).ok()?.parse().ok()?;
        let m: u32 = std::str::from_utf8(&bytes[5..7]).ok()?.parse().ok()?;
        let d: u32 = std::str::from_utf8(&bytes[8..10]).ok()?.parse().ok()?;
        if y == 0 || !(1..=12).contains(&m) || !(1..=31).contains(&d) {
            return None;
        }
        Some(format!("{y:04}-{m:02}-{d:02}"))
    };

    let first = u32_at(t + 4)?;
    if first < 8 {
        return None;
    }
    let ifd0 = read_ifd(first);
    let sub = ifd0
        .get(&0x8769)
        .map(|ex| read_ifd(ex.value))
        .unwrap_or_default();

    parse_day(read_ascii(sub.get(&0x9003)))
        .or_else(|| parse_day(read_ascii(sub.get(&0x9004))))
        .or_else(|| parse_day(read_ascii(ifd0.get(&0x0132))))
}
