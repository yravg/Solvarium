//! WebAssembly engine-rule fuel instrumentation & FNV-1a hash
//! (port of `app/src/plugins/wasmRule.ts`).
//!
//! Pure binary WebAssembly 2.0 (non-SIMD) parser & fuel-metering rewriter:
//! - Refuses imports, start functions, shared/64-bit memory, >256 memory pages, and unknown opcodes.
//! - Injects exported mutable i64 global `__fuel` and decrements it on every function entry & loop.
//! - Zero external dependencies, zero panics on truncated/malformed binaries.

use serde::{Deserialize, Serialize};

pub const DEFAULT_FUEL: u64 = 50_000_000;
pub const MAX_PAGES: u32 = 256;
const MAGIC: [u8; 8] = [0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00];

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct WasmInstrumentResult {
    pub ok: bool,
    pub bytes: Option<Vec<u8>>,
    pub error: String,
}

/// 8-hex-digit FNV-1a 32-bit hash over module bytes (`#hash` of calc stamp).
#[must_use]
pub fn wasm_hash(bytes: &[u8]) -> String {
    let mut h: u32 = 0x811c_9dc5;
    for &b in bytes {
        h ^= u32::from(b);
        h = h.wrapping_mul(0x0100_0193);
    }
    format!("{h:08x}")
}

struct ByteReader<'a> {
    b: &'a [u8],
    pos: usize,
    end: usize,
}

impl<'a> ByteReader<'a> {
    fn new(b: &'a [u8], pos: usize, end: usize) -> Self {
        Self {
            b,
            pos,
            end: end.min(b.len()),
        }
    }

    fn byte(&mut self) -> Result<u8, String> {
        if self.pos >= self.end {
            return Err("the module ends early".into());
        }
        let c = self.b[self.pos];
        self.pos += 1;
        Ok(c)
    }

    fn u32(&mut self) -> Result<u32, String> {
        let mut x: u64 = 0;
        let mut s: u32 = 0;
        loop {
            let c = self.byte()?;
            x += u64::from(c & 0x7f) << s;
            s += 7;
            if s > 35 {
                return Err("bad LEB number".into());
            }
            if c & 0x80 == 0 {
                break;
            }
        }
        u32::try_from(x).map_err(|_| "bad LEB number".into())
    }

    fn skip_leb(&mut self) -> Result<(), String> {
        let mut n = 0;
        loop {
            let c = self.byte()?;
            n += 1;
            if n > 10 {
                return Err("bad LEB number".into());
            }
            if c & 0x80 == 0 {
                return Ok(());
            }
        }
    }

    fn skip(&mut self, n: usize) -> Result<(), String> {
        if self.pos.saturating_add(n) > self.end {
            return Err("the module ends early".into());
        }
        self.pos += n;
        Ok(())
    }
}

fn leb(mut n: u32) -> Vec<u8> {
    let mut out = Vec::new();
    loop {
        let mut c = (n & 0x7f) as u8;
        n >>= 7;
        if n != 0 {
            c |= 0x80;
        }
        out.push(c);
        if n == 0 {
            break;
        }
    }
    out
}

fn vec_bytes(items: &[Vec<u8>]) -> Vec<u8> {
    let mut out = leb(items.len() as u32);
    for it in items {
        out.extend_from_slice(it);
    }
    out
}

fn section(id: u8, body: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(1 + 5 + body.len());
    out.push(id);
    out.extend_from_slice(&leb(body.len() as u32));
    out.extend_from_slice(body);
    out
}

fn skip_block_type(r: &mut ByteReader<'_>) -> Result<(), String> {
    let c = r.byte()?;
    if c == 0x40 || (0x6f..=0x7f).contains(&c) {
        return Ok(());
    }
    r.pos -= 1;
    r.skip_leb()
}

fn skip_instr(r: &mut ByteReader<'_>, op: u8) -> Result<(), String> {
    if op <= 0x01
        || matches!(op, 0x05 | 0x0b | 0x0f | 0x1a | 0x1b | 0xd1)
        || (0x45..=0xc4).contains(&op)
    {
        return Ok(());
    }
    if (0x02..=0x04).contains(&op) {
        return skip_block_type(r);
    }
    if matches!(op, 0x0c | 0x0d | 0x10 | 0xd2) || (0x20..=0x26).contains(&op) {
        return r.skip_leb();
    }
    if op == 0x0e {
        let n = r.u32()? as usize;
        for _ in 0..=n {
            r.skip_leb()?;
        }
        return Ok(());
    }
    if op == 0x11 {
        r.skip_leb()?;
        r.skip_leb()?;
        return Ok(());
    }
    if op == 0x1c {
        let n = r.u32()? as usize;
        return r.skip(n);
    }
    if (0x28..=0x3e).contains(&op) {
        r.skip_leb()?;
        r.skip_leb()?;
        return Ok(());
    }
    if matches!(op, 0x3f | 0x40 | 0xd0 | 0x41 | 0x42) {
        return r.skip_leb();
    }
    if op == 0x43 {
        return r.skip(4);
    }
    if op == 0x44 {
        return r.skip(8);
    }
    if op == 0xfc {
        let sub = r.u32()?;
        if sub <= 7 {
            return Ok(());
        }
        if matches!(sub, 8 | 10 | 12 | 14) {
            r.skip_leb()?;
            r.skip_leb()?;
            return Ok(());
        }
        if matches!(sub, 9 | 11 | 13 | 15..=17) {
            return r.skip_leb();
        }
    }
    Err(format!("opcode 0x{op:x} is not allowed in an engine rule"))
}

/// Instrument a WebAssembly module with `__fuel` metering, or return `{ ok: false, error }`.
#[must_use]
pub fn instrument(input: &[u8]) -> WasmInstrumentResult {
    match instrument_inner(input) {
        Ok(bytes) => WasmInstrumentResult {
            ok: true,
            bytes: Some(bytes),
            error: String::new(),
        },
        Err(error) => WasmInstrumentResult {
            ok: false,
            bytes: None,
            error,
        },
    }
}

fn instrument_inner(b: &[u8]) -> Result<Vec<u8>, String> {
    if b.len() < 8 || b[..8] != MAGIC {
        return Err("not a WebAssembly module".into());
    }
    let mut r = ByteReader::new(b, 8, b.len());
    let mut secs: Vec<(u8, usize, usize)> = Vec::new();
    while r.pos < b.len() {
        let id = r.byte()?;
        let size = r.u32()? as usize;
        let start = r.pos;
        r.skip(size)?;
        secs.push((id, start, start + size));
    }
    let find_sec = |id: u8| secs.iter().copied().find(|(sid, _, _)| *sid == id);
    if find_sec(2).is_some() {
        return Err("an engine rule may not import anything".into());
    }
    if find_sec(8).is_some() {
        return Err("an engine rule may not have a start function".into());
    }
    if find_sec(7).is_none() {
        return Err("the module exports nothing".into());
    }

    let mut mems: Vec<Vec<u8>> = Vec::new();
    if let Some((_, mstart, mend)) = find_sec(5) {
        let mut mr = ByteReader::new(b, mstart, mend);
        let count = mr.u32()?;
        for _ in 0..count {
            let flag = mr.byte()?;
            if flag > 1 {
                return Err("shared or 64-bit memory is not allowed in an engine rule".into());
            }
            let min = mr.u32()?;
            let max = if flag != 0 { mr.u32()? } else { MAX_PAGES };
            if min > MAX_PAGES || max > MAX_PAGES {
                return Err(format!(
                    "an engine rule may use at most {MAX_PAGES} memory pages (16 MiB)"
                ));
            }
            let mut m = vec![0x01];
            m.extend_from_slice(&leb(min));
            m.extend_from_slice(&leb(max));
            mems.push(m);
        }
    }

    let n_globals = if let Some((_, gstart, gend)) = find_sec(6) {
        ByteReader::new(b, gstart, gend).u32()?
    } else {
        0
    };
    let f_idx = leb(n_globals);
    let mut check = Vec::new();
    // if fuel == 0 trap; fuel -= 1
    check.push(0x23);
    check.extend_from_slice(&f_idx);
    check.extend_from_slice(&[0x50, 0x04, 0x40, 0x00, 0x0b, 0x23]);
    check.extend_from_slice(&f_idx);
    check.extend_from_slice(&[0x42, 0x01, 0x7d, 0x24]);
    check.extend_from_slice(&f_idx);

    let fuel_global: Vec<u8> = vec![0x7e, 0x01, 0x42, 0x00, 0x0b];
    let mut fuel_export: Vec<u8> = leb(6);
    fuel_export.extend_from_slice(b"__fuel");
    fuel_export.push(0x03);
    fuel_export.extend_from_slice(&f_idx);

    let has_globals = find_sec(6).is_some();
    let mut out = MAGIC.to_vec();

    for &(id, start, end) in &secs {
        let body = &b[start..end];
        if id == 7 && !has_globals {
            out.extend_from_slice(&section(6, &vec_bytes(std::slice::from_ref(&fuel_global))));
        }
        if id == 5 {
            out.extend_from_slice(&section(5, &vec_bytes(&mems)));
            continue;
        }
        if id == 6 {
            let mut rr = ByteReader::new(b, start, end);
            let n = rr.u32()?;
            let mut new_body = leb(n + 1);
            new_body.extend_from_slice(&b[rr.pos..end]);
            new_body.extend_from_slice(&fuel_global);
            out.extend_from_slice(&section(6, &new_body));
            continue;
        }
        if id == 7 {
            let mut rr = ByteReader::new(b, start, end);
            let n = rr.u32()?;
            let mut new_body = leb(n + 1);
            new_body.extend_from_slice(&b[rr.pos..end]);
            new_body.extend_from_slice(&fuel_export);
            out.extend_from_slice(&section(7, &new_body));
            continue;
        }
        if id == 10 {
            let mut rr = ByteReader::new(b, start, end);
            let n = rr.u32()?;
            let mut bodies: Vec<Vec<u8>> = Vec::with_capacity(n as usize);
            for _ in 0..n {
                let size = rr.u32()? as usize;
                let fend = rr.pos.saturating_add(size);
                if fend > end {
                    return Err("the module ends early".into());
                }
                let mut fr = ByteReader::new(b, rr.pos, fend);
                let nl = fr.u32()?;
                for _ in 0..nl {
                    fr.skip_leb()?;
                    fr.byte()?;
                }
                let mut code = Vec::new();
                code.extend_from_slice(&b[rr.pos..fr.pos]);
                code.extend_from_slice(&check);
                let mut from = fr.pos;
                while fr.pos < fend {
                    let op = fr.byte()?;
                    skip_instr(&mut fr, op)?;
                    if op == 0x03 {
                        code.extend_from_slice(&b[from..fr.pos]);
                        code.extend_from_slice(&check);
                        from = fr.pos;
                    }
                }
                code.extend_from_slice(&b[from..fend]);
                let mut entry = leb(code.len() as u32);
                entry.extend_from_slice(&code);
                bodies.push(entry);
                rr.pos = fend;
            }
            out.extend_from_slice(&section(10, &vec_bytes(&bodies)));
            continue;
        }
        out.extend_from_slice(&section(id, body));
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn minimal_valid_wasm() -> Vec<u8> {
        // (module (func (export "f") (result i32) i32.const 42))
        vec![
            0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00, // magic + v1
            0x01, 0x05, 0x01, 0x60, 0x00, 0x01, 0x7f, // type: () -> i32
            0x03, 0x02, 0x01, 0x00, // func 0 -> type 0
            0x07, 0x05, 0x01, 0x01, b'f', 0x00, 0x00, // export "f" -> func 0
            0x0a, 0x06, 0x01, 0x04, 0x00, 0x41, 0x2a,
            0x0b, // code: 0 locals, i32.const 42, end
        ]
    }

    #[test]
    fn hashes_and_instruments_minimal_wasm() {
        let m = minimal_valid_wasm();
        let h = wasm_hash(&m);
        assert_eq!(h.len(), 8);
        let res = instrument(&m);
        assert!(res.ok, "err: {}", res.error);
        let out = res.bytes.unwrap();
        assert!(out.len() > m.len());
        assert!(out.windows(6).any(|w| w == b"__fuel"));
    }

    #[test]
    fn rejects_invalid_and_truncated_modules() {
        assert!(!instrument(&[]).ok);
        assert!(!instrument(&[0, 1, 2, 3]).ok);
        // Import section present (id = 2)
        let bad = vec![
            0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00, 0x02, 0x01, 0x00,
        ];
        let r = instrument(&bad);
        assert!(!r.ok);
        assert!(r.error.contains("import"));
    }
}
