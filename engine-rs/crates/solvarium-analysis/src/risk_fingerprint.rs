//! Risk run fingerprint FNV-1a 32-bit kernel (`app/src/analysis/risk/fingerprint.ts`).

/// FNV-1a 32-bit over UTF-16 code units of a string (exact match with JS `charCodeAt(i)` loop).
pub fn risk_fnv1a_str_typed(s: &str) -> u32 {
    let mut h: u32 = 0x811c_9dc5;
    if s.is_ascii() {
        for &b in s.as_bytes() {
            h ^= b as u32;
            h = h.wrapping_mul(0x0100_0193);
        }
    } else {
        for cu in s.encode_utf16() {
            h ^= cu as u32;
            h = h.wrapping_mul(0x0100_0193);
        }
    }
    h
}

/// FNV-1a 32-bit over a UTF-16 code unit slice.
pub fn risk_fnv1a_utf16_typed(code_units: &[u16]) -> u32 {
    let mut h: u32 = 0x811c_9dc5;
    for &cu in code_units {
        h ^= cu as u32;
        h = h.wrapping_mul(0x0100_0193);
    }
    h
}

/// FNV-1a 32-bit over a byte slice (ASCII fast path for zero-copy `Uint8Array`).
pub fn risk_fnv1a_bytes_typed(bytes: &[u8]) -> u32 {
    let mut h: u32 = 0x811c_9dc5;
    for &b in bytes {
        h ^= b as u32;
        h = h.wrapping_mul(0x0100_0193);
    }
    h
}
